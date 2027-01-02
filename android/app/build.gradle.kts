plugins {
    id("com.android.application") version "9.5.3"
}

// The key riders' apps are signed with: a file and its password from the
// workflow. Without them a debug key of this machine, for an app to try.
val key = System.getenv("ANDROID_KEYSTORE_FILE").orEmpty()

android {
    namespace = "nl.yannie.waaier"
    compileSdk { version = release(37) }

    defaultConfig {
        applicationId = "nl.yannie.waaier"
        minSdk = 31 // below it a search for a trainer takes the location permission; Chrome serves older phones
        targetSdk = 37
        versionName = rootDir.resolve("../app/version.txt").readText().trim()
        versionCode = System.getenv("APP_BUILD")?.toIntOrNull() ?: 1
    }

    // The web app, as app/bundle.mjs makes it for this app.
    sourceSets["main"].assets.directories.add("../../build/android")
    androidResources {
        // Packed already: read as they are, with their size.
        noCompress += listOf("bin", "woff2", "webp", "png", "jpg")
    }

    signingConfigs {
        if (key.isNotEmpty()) {
            create("riders") {
                storeFile = file(key)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = "waaier"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName(if (key.isNotEmpty()) "riders" else "debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // What Google Play wants to know of the libraries, in a block only Google can read.
    dependenciesInfo {
        includeInApk = false
    }
    lint {
        abortOnError = true
        textReport = true
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
    implementation("com.android.billingclient:billing:9.2.1") // the host's pass (Pass.kt)
    testImplementation("junit:junit:4.13.2")
}
