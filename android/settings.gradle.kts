// The Android app (docs/apps.md): one module, app. The workflow builds it
// (.github/workflows/android.yml); by hand `make apk`. Maven Central at times
// refuses GitHub's many machines, so Google's copy of it goes first.
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "indoor-tourist"
include(":app")
