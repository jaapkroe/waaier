// The Android app (docs/apps.md): one module, app. The workflow builds it
// (.github/workflows/android.yml); by hand `make apk`.
pluginManagement {
    repositories {
        google()
        mavenCentral()
    }
}
dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "waaier"
include(":app")
