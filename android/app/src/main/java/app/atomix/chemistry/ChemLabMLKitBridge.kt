package app.atomix.chemistry

import android.app.Activity
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext
import com.google.mlkit.vision.digitalink.recognition.WritingArea
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Native bridge for the ATOMIX WebView.
 * Every entry point runs off the UI thread, serialised on one worker, and catches Throwable
 * (not just Exception) so an ML Kit / native-library failure becomes a JS error message
 * instead of killing the whole app.
 */
class ChemLabMLKitBridge(
    private val activity: Activity,
    private val webView: WebView
) {
    private val worker: ExecutorService = Executors.newSingleThreadExecutor()
    private val inkLock = Any()
    private var inkModel: DigitalInkRecognitionModel? = null
    private var inkRecognizer: DigitalInkRecognizer? = null
    @Volatile private var closed = false

    /** Call from Activity.onDestroy. */
    fun shutdown() {
        closed = true
        worker.shutdownNow()
        synchronized(inkLock) {
            try { inkRecognizer?.close() } catch (_: Throwable) {}
            inkRecognizer = null
            inkModel = null
        }
    }

    private fun submit(requestId: String, fallback: String, block: () -> Unit) {
        if (closed) return
        try {
            worker.execute {
                try { block() } catch (t: Throwable) {
                    Log.e(TAG, "$fallback", t)
                    callback(requestId, JSONObject().put("error", t.message ?: fallback))
                }
            }
        } catch (t: Throwable) {
            Log.e(TAG, "submit failed", t)
            callback(requestId, JSONObject().put("error", fallback))
        }
    }

    private fun getInkRecognizer(): Pair<DigitalInkRecognitionModel, DigitalInkRecognizer>? =
        synchronized(inkLock) {
            val m0 = inkModel
            val r0 = inkRecognizer
            if (m0 != null && r0 != null) return Pair(m0, r0)
            val identifier = DigitalInkRecognitionModelIdentifier.fromLanguageTag("en-US") ?: return null
            val model = DigitalInkRecognitionModel.builder(identifier).build()
            val rec = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build())
            inkModel = model
            inkRecognizer = rec
            Pair(model, rec)
        }

    @JavascriptInterface
    fun recognizeDigitalInk(requestId: String, payload: String) {
        submit(requestId, "Digital ink recognition failed") {
            val json = JSONObject(payload)
            val width = json.optDouble("width", 900.0).toFloat().coerceAtLeast(1f)
            val height = json.optDouble("height", 190.0).toFloat().coerceAtLeast(1f)
            val strokesJson = json.optJSONArray("strokes") ?: JSONArray()
            val inkBuilder = Ink.builder()
            var total = 0
            var strokeCount = 0

            for (i in 0 until strokesJson.length()) {
                val points = strokesJson.optJSONArray(i) ?: continue
                val strokeBuilder = Ink.Stroke.builder()
                var added = false
                for (j in 0 until points.length()) {
                    if (total >= MAX_POINTS) break
                    val point = points.optJSONObject(j) ?: continue
                    val x = point.optDouble("x", Double.NaN)
                    val y = point.optDouble("y", Double.NaN)
                    if (x.isNaN() || y.isNaN() || x.isInfinite() || y.isInfinite()) continue
                    val t = point.optLong("t", System.currentTimeMillis())
                    strokeBuilder.addPoint(Ink.Point.create(x.toFloat(), y.toFloat(), t))
                    added = true
                    total++
                }
                if (added) { inkBuilder.addStroke(strokeBuilder.build()); strokeCount++ }
            }
            if (strokeCount == 0) {
                callback(requestId, JSONObject().put("candidates", JSONArray()))
                return@submit
            }

            val ink = inkBuilder.build()
            val pair = getInkRecognizer()
            if (pair == null) {
                callback(requestId, JSONObject().put("error", "English digital-ink model is unavailable"))
                return@submit
            }
            val model = pair.first
            val recognizer = pair.second
            val manager = RemoteModelManager.getInstance()

            fun runRecognition() {
                try {
                    val context = RecognitionContext.builder()
                        .setWritingArea(WritingArea(width, height))
                        .build()
                    recognizer.recognize(ink, context)
                        .addOnSuccessListener { result ->
                            try {
                                val candidates = JSONArray()
                                result.candidates.take(5).forEach { candidate ->
                                    candidates.put(JSONObject().put("text", candidate.text))
                                }
                                callback(requestId, JSONObject().put("candidates", candidates))
                            } catch (t: Throwable) {
                                Log.e(TAG, "ink success handler", t)
                                callback(requestId, JSONObject().put("error", t.message ?: "Bad recognition result"))
                            }
                        }
                        .addOnFailureListener { error ->
                            callback(requestId, JSONObject().put("error", error.message ?: "Digital ink recognition failed"))
                        }
                } catch (t: Throwable) {
                    Log.e(TAG, "ink recognize", t)
                    callback(requestId, JSONObject().put("error", t.message ?: "Digital ink recognition failed"))
                }
            }

            manager.isModelDownloaded(model)
                .addOnSuccessListener { downloaded ->
                    try {
                        if (downloaded) {
                            runRecognition()
                        } else {
                            manager.download(model, DownloadConditions.Builder().build())
                                .addOnSuccessListener { runRecognition() }
                                .addOnFailureListener { error ->
                                    callback(requestId, JSONObject().put("error", "Could not download the ML Kit handwriting model: ${error.message}"))
                                }
                        }
                    } catch (t: Throwable) {
                        Log.e(TAG, "ink model check", t)
                        callback(requestId, JSONObject().put("error", t.message ?: "ML Kit model error"))
                    }
                }
                .addOnFailureListener { error ->
                    callback(requestId, JSONObject().put("error", error.message ?: "Could not check ML Kit model"))
                }
        }
    }

    @JavascriptInterface
    fun recognizeImageText(requestId: String, payload: String) {
        processImagePayload(requestId, payload, "Image text recognition failed") { image, done ->
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            recognizer.process(image)
                .addOnSuccessListener { result ->
                    done(JSONObject().put("text", result.text))
                    recognizer.close()
                }
                .addOnFailureListener { error ->
                    done(JSONObject().put("error", error.message ?: "Image text recognition failed"))
                    recognizer.close()
                }
        }
    }

    private fun callback(requestId: String, result: JSONObject) {
        if (closed) return
        try {
            val idLiteral = JSONObject.quote(requestId)
            val payloadLiteral = JSONObject.quote(result.toString())
            val js = "window.ChemLabMLKitCallback && window.ChemLabMLKitCallback($idLiteral, $payloadLiteral);"
            webView.post {
                try { if (!closed) webView.evaluateJavascript(js, null) } catch (t: Throwable) { Log.e(TAG, "evaluateJavascript", t) }
            }
        } catch (t: Throwable) {
            Log.e(TAG, "callback", t)
        }
    }

    /** Label visible content in an image using ML Kit's general image-labeling model. */
    @JavascriptInterface
    fun labelImage(requestId: String, payload: String) {
        processImagePayload(requestId, payload, "Image labelling failed") { image, done ->
            val labeler = ImageLabeling.getClient(ImageLabelerOptions.DEFAULT_OPTIONS)
            labeler.process(image)
                .addOnSuccessListener { labels ->
                    val items = JSONArray()
                    labels.forEach { label ->
                        items.put(JSONObject()
                            .put("text", label.text)
                            .put("confidence", label.confidence.toDouble())
                            .put("index", label.index))
                    }
                    done(JSONObject().put("labels", items))
                    labeler.close()
                }
                .addOnFailureListener { error ->
                    done(JSONObject().put("error", error.message ?: "Image labelling failed"))
                    labeler.close()
                }
        }
    }

    /** Detect multiple objects in a still image and return bounding data. */
    @JavascriptInterface
    fun detectObjects(requestId: String, payload: String) {
        processImagePayload(requestId, payload, "Object detection failed") { image, done ->
            val options = ObjectDetectorOptions.Builder()
                .setDetectorMode(ObjectDetectorOptions.SINGLE_IMAGE_MODE)
                .enableMultipleObjects()
                .enableClassification()
                .build()
            val detector = ObjectDetection.getClient(options)
            detector.process(image)
                .addOnSuccessListener { objects ->
                    val items = JSONArray()
                    objects.forEach { detected ->
                        val bounds = detected.boundingBox
                        val labels = JSONArray()
                        detected.labels.forEach { label ->
                            labels.put(JSONObject()
                                .put("text", label.text)
                                .put("confidence", label.confidence.toDouble())
                                .put("index", label.index))
                        }
                        items.put(JSONObject()
                            .put("left", bounds.left)
                            .put("top", bounds.top)
                            .put("right", bounds.right)
                            .put("bottom", bounds.bottom)
                            .put("trackingId", detected.trackingId ?: JSONObject.NULL)
                            .put("labels", labels))
                    }
                    done(JSONObject().put("objects", items))
                    detector.close()
                }
                .addOnFailureListener { error ->
                    done(JSONObject().put("error", error.message ?: "Object detection failed"))
                    detector.close()
                }
        }
    }

    private fun processImagePayload(
        requestId: String,
        payload: String,
        fallbackMessage: String,
        process: (InputImage, (JSONObject) -> Unit) -> Unit
    ) {
        submit(requestId, fallbackMessage) {
            val json = JSONObject(payload)
            val encoded = json.getString("data")
            val bytes = Base64.decode(encoded, Base64.DEFAULT)
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                ?: throw IllegalArgumentException("Could not decode the selected image")
            val image = InputImage.fromBitmap(bitmap, 0)
            process(image) { result ->
                callback(requestId, result)
                try { bitmap.recycle() } catch (_: Throwable) {}
            }
        }
    }

    private companion object {
        const val TAG = "AtomixBridge"
        const val MAX_POINTS = 20000
    }
}
