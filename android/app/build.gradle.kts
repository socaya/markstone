plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.vitalworks.vitalgeo"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.vitalworks.vitalgeo"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "0.3.0"
        val key = providers.gradleProperty("MARKSTONE_MAPTILER_KEY")
            .orElse(providers.gradleProperty("VITALGEO_MAPTILER_KEY")).orNull.orEmpty()
        require(key.matches(Regex("[A-Za-z0-9_-]*")))
        buildConfigField("String", "MAP_KEY", "\"$key\"")
    }
    sourceSets["test"].resources.srcDir("../../contracts/examples")
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildTypes {
        getByName("debug") {
            isMinifyEnabled = false
            // Surface the published versionName inside Kotlin so the About card in
            // Preferences stays in lockstep with the launcher label. Debug builds
            // get a `-debug` suffix so QA reports are unambiguous.
            buildConfigField("String", "APP_VERSION_NAME", "\"0.3.0-debug\"")
        }
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            buildConfigField("String", "APP_VERSION_NAME", "\"0.3.0\"")
        }
    }
    packaging {
        resources {
            excludes += setOf(
                "META-INF/AL2.0",
                "META-INF/LGPL2.1",
                "META-INF/LICENSE.md",
                "META-INF/NOTICE.md",
            )
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.06.01"))
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.1")
    implementation("org.maplibre.gl:android-sdk:11.13.5")
    implementation("net.sf.geographiclib:GeographicLib-Java:2.1")
    implementation("org.locationtech.jts:jts-core:1.20.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
