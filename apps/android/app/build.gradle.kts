plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.useyuva.app"
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }
    defaultConfig {
        applicationId = "com.useyuva.app"
        minSdk = 36
        targetSdk = 37
        versionCode = 1
        versionName = providers.gradleProperty("yuva.version").get()
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // The Firebase project of whoever builds the app. Without these it does not offer notifications.
        for (name in listOf("project", "app_id", "api_key", "sender_id")) {
            val value = providers.gradleProperty("yuva.firebase.$name").getOrElse("")
            buildConfigField("String", "FIREBASE_${name.uppercase()}", "\"$value\"")
        }
    }
    androidResources {
        generateLocaleConfig = true
        localeFilters += listOf("en", "tr", "de")
    }
    buildFeatures {
        buildConfig = true
        compose = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

// The server's own test opens the same file.
val pushFixture = rootDir.resolve("../../api/internal/api/testdata/device_push.json")
tasks.withType<Test>().configureEach {
    inputs.file(pushFixture).withPathSensitivity(PathSensitivity.NONE)
    systemProperty("yuva.pushFixture", pushFixture.canonicalPath)
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.firebase.messaging)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.junit)
    androidTestImplementation(libs.androidx.test.runner)
}
