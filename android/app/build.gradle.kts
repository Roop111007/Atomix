plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.atomix.chemistry"
    compileSdk = 35
    defaultConfig {
        applicationId = "app.atomix.chemistry"
        minSdk = 23
        targetSdk = 35
        versionCode = 3
        versionName = "1.0.3"
        // Include x86_64 so emulators (BlueStacks, Android Studio AVD, Windows Subsystem) get the
        // ML Kit native libraries. arm64-v8a/armeabi-v7a cover real phones.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.mlkit:digital-ink-recognition:19.0.0")
    implementation("com.google.mlkit:text-recognition:16.0.1")
    implementation("com.google.mlkit:image-labeling:17.0.9")
    implementation("com.google.mlkit:object-detection:17.0.2")
}
