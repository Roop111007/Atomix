package app.atomix.chemistry

import android.app.Activity
import android.graphics.BitmapFactory
import android.util.Base64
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
import com.google.mlkit.vision.barcode.Barcode
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import com.google.mlkit.vision.objects.ObjectDetection
import com.google.mlkit.vision.objects.defaults.ObjectDetectorOptions
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import org.json.JSONArray
import org.json.JSONObject

/**
 * Optional native bridge for the ChemLab 3D HTML app.
 * Add it to the trusted local WebView host with:
 * webView.addJavascriptInterface(ChemLabMLKitBridge(activity, webView), "ChemLabMLKit")
 */
class ChemLabMLKitBridge(
    private val activity: Activity,
    private val webView: WebView
) {
    @JavascriptInterface
    fun recognizeDigitalInk(requestId: String, payload: String) {
        try {
            val json = JSONObject(payload)
            val width = json.optDouble("width", 900.0).toFloat().coerceAtLeast(1f)
            val height = json.optDouble("height", 190.0).toFloat().coerceAtLeast(1f)
            val strokesJson = json.optJSONArray("strokes") ?: JSONArray()
            val inkBuilder = Ink.builder()

            for (i in 0 until strokesJson.length()) {
                val points = strokesJson.optJSONArray(i) ?: continue
                val strokeBuilder = Ink.Stroke.builder()
                var added = false
                for (j in 0 until points.length()) {
                    val point = points.optJSONObject(j) ?: continue
                    val x = point.optDouble("x", Double.NaN)
                    val y = point.optDouble("y", Double.NaN)
                    if (x.isNaN() || y.isNaN()) continue
                    val t = point.optLong("t", System.currentTimeMillis())
                    strokeBuilder.addPoint(Ink.Point.create(x.toFloat(), y.toFloat(), t))
                    added = true
                }
                if (added) inkBuilder.addStroke(strokeBuilder.build())
            }

            val ink = inkBuilder.build()
            val identifier = DigitalInkRecognitionModelIdentifier.fromLanguageTag("en-US")
            if (identifier == null) {
                callback(requestId, JSONObject().put("error", "English digital-ink model is unavailable"))
                return
            }
            val model = DigitalInkRecognitionModel.builder(identifier).build()
            val recognizer = DigitalInkRecognition.getClient(
                DigitalInkRecognizerOptions.builder(model).build()
            )
            val manager = RemoteModelManager.getInstance()

            fun runRecognition() {
                val context = RecognitionContext.builder()
                    .setWritingArea(WritingArea(width, height))
                    .build()
                recognizer.recognize(ink, context)
                    .addOnSuccessListener { result ->
                        val candidates = JSONArray()
                        result.candidates.take(5).forEach { candidate ->
                            candidates.put(JSONObject().put("text", candidate.text))
                        }
                        callback(requestId, JSONObject().put("candidates", candidates))
                        recognizer.close()
                    }
                    .addOnFailureListener { error ->
                        callback(requestId, JSONObject().put("error", error.message ?: "Digital ink recognition failed"))
                        recognizer.close()
                    }
            }

            manager.isModelDownloaded(model)
                .addOnSuccessListener { downloaded ->
                    if (downloaded) {
                        runRecognition()
                    } else {
                        manager.download(model, DownloadConditions.Builder().build())
                            .addOnSuccessListener { runRecognition() }
                            .addOnFailureListener { error ->
                                callback(requestId, JSONObject().put("error", "Could not download the ML Kit handwriting model: ${error.message}"))
                                recognizer.close()
                            }
                    }
                }
                .addOnFailureListener { error ->
                    callback(requestId, JSONObject().put("error", error.message ?: "Could not check ML Kit model"))
                    recognizer.close()
                }
        } catch (error: Exception) {
            callback(requestId, JSONObject().put("error", error.message ?: "Invalid handwriting payload"))
        }
    }

    @JavascriptInterface
    fun recognizeImageText(requestId: String, payload: String) {
        try {
            val json = JSONObject(payload)
            val encoded = json.getString("data")
            val bytes = Base64.decode(encoded, Base64.DEFAULT)
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                ?: throw IllegalArgumentException("Could not decode the selected image")
            val image = InputImage.fromBitmap(bitmap, 0)
            val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            recognizer.process(image)
                .addOnSuccessListener { result ->
                    callback(requestId, JSONObject().put("text", result.text))
                    recognizer.close()
                    bitmap.recycle()
                }
                .addOnFailureListener { error ->
                    callback(requestId, JSONObject().put("error", error.message ?: "Image text recognition failed"))
                    recognizer.close()
                    bitmap.recycle()
                }
        } catch (error: Exception) {
            callback(requestId, JSONObject().put("error", error.message ?: "Invalid image payload"))
        }
    }

    private fun callback(requestId: String, result: JSONObject) {
        val idLiteral = JSONObject.quote(requestId)
        val payloadLiteral = JSONObject.quote(result.toString())
        val js = "window.ChemLabMLKitCallback && window.ChemLabMLKitCallback($idLiteral, $payloadLiteral);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    /** Scan all supported barcode formats from a base64 image payload. */
    @JavascriptInterface
    fun scanBarcodes(requestId: String, payload: String) {
        processImagePayload(requestId, payload, "Barcode scanning failed") { image, done ->
            val options = BarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_ALL_FORMATS)
                .build()
            val scanner = BarcodeScanning.getClient(options)
            scanner.process(image)
                .addOnSuccessListener { results ->
                    val items = JSONArray()
                    results.forEach { code ->
                        items.put(JSONObject()
                            .put("rawValue", code.rawValue ?: "")
                            .put("displayValue", code.displayValue ?: "")
                            .put("format", code.format))
                    }
                    done(JSONObject().put("barcodes", items))
                    scanner.close()
                }
                .addOnFailureListener { error ->
                    done(JSONObject().put("error", error.message ?: "Barcode scanning failed"))
                    scanner.close()
                }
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
                            .put("confidence", label.confidence)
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

    /** Detect multiple objects in a still image and return normalized bounding data. */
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
                                .put("confidence", label.confidence)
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

    /** Identify the most likely language of a supplied text string. */
    @JavascriptInterface
    fun identifyLanguage(requestId: String, payload: String) {
        try {
            val text = JSONObject(payload).optString("text")
            val identifier = LanguageIdentification.getClient()
            identifier.identifyLanguage(text)
                .addOnSuccessListener { language ->
                    callback(requestId, JSONObject().put("languageTag", language))
                    identifier.close()
                }
                .addOnFailureListener { error ->
                    callback(requestId, JSONObject().put("error", error.message ?: "Language identification failed"))
                    identifier.close()
                }
        } catch (error: Exception) {
            callback(requestId, JSONObject().put("error", error.message ?: "Invalid language payload"))
        }
    }

    /** Translate text between supported BCP-47 language tags, downloading models on demand. */
    @JavascriptInterface
    fun translateText(requestId: String, payload: String) {
        try {
            val json = JSONObject(payload)
            val text = json.optString("text")
            val sourceTag = json.optString("sourceLanguage")
            val targetTag = json.optString("targetLanguage")
            val source = TranslateLanguage.fromLanguageTag(sourceTag)
            val target = TranslateLanguage.fromLanguageTag(targetTag)
            if (source == null || target == null) {
                callback(requestId, JSONObject().put("error", "Unsupported source or target language tag"))
                return
            }
            val translator = Translation.getClient(
                TranslatorOptions.Builder()
                    .setSourceLanguage(source)
                    .setTargetLanguage(target)
                    .build()
            )
            translator.downloadModelIfNeeded(DownloadConditions.Builder().build())
                .addOnSuccessListener {
                    translator.translate(text)
                        .addOnSuccessListener { translated ->
                            callback(requestId, JSONObject().put("text", translated))
                            translator.close()
                        }
                        .addOnFailureListener { error ->
                            callback(requestId, JSONObject().put("error", error.message ?: "Translation failed"))
                            translator.close()
                        }
                }
                .addOnFailureListener { error ->
                    callback(requestId, JSONObject().put("error", error.message ?: "Could not download translation model"))
                    translator.close()
                }
        } catch (error: Exception) {
            callback(requestId, JSONObject().put("error", error.message ?: "Invalid translation payload"))
        }
    }

    private fun processImagePayload(
        requestId: String,
        payload: String,
        fallbackMessage: String,
        process: (InputImage, (JSONObject) -> Unit) -> Unit
    ) {
        try {
            val json = JSONObject(payload)
            val encoded = json.getString("data")
            val bytes = Base64.decode(encoded, Base64.DEFAULT)
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                ?: throw IllegalArgumentException("Could not decode the selected image")
            val image = InputImage.fromBitmap(bitmap, 0)
            process(image) { result ->
                callback(requestId, result)
                bitmap.recycle()
            }
        } catch (error: Exception) {
            callback(requestId, JSONObject().put("error", error.message ?: fallbackMessage))
        }
    }

}
