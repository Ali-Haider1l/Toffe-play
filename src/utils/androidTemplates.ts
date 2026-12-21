import type {
  EpgProgram,
  GeneratedTextFile,
  StreamChannel,
  WebOsAppConfig,
} from '../types/webos';
import { sanitizeAppId, sanitizeVersion } from './webosTemplates';

export function sanitizeAndroidPackage(raw: string): string {
  const base = sanitizeAppId(raw)
    .replace(/-/g, '_')
    .split('.')
    .map((seg) => seg.replace(/[^a-z0-9_]/g, ''))
    .filter(Boolean)
    .map((seg) => (/^[0-9]/.test(seg) ? `a${seg}` : seg));
  if (base.length < 2) return 'com.toffeetv.android';
  return base.join('.');
}

export function getAndroidZipFilename(config: WebOsAppConfig): string {
  const pkg = sanitizeAndroidPackage(config.id).replace(/\./g, '-');
  const ver = sanitizeVersion(config.version);
  return `${pkg}-android-v${ver}.zip`;
}

function xmlEscape(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function versionCodeFromSemver(ver: string): number {
  const parts = sanitizeVersion(ver).split('.').map((n) => parseInt(n, 10) || 0);
  const major = Math.min(99, parts[0] || 4);
  const minor = Math.min(99, parts[1] || 0);
  const patch = Math.min(99, parts[2] || 0);
  return Math.max(1, major * 10000 + minor * 100 + patch);
}

function pkgToPath(pkg: string): string {
  return pkg.replace(/\./g, '/');
}

export interface AndroidProjectFile extends GeneratedTextFile {
  zipPath: string;
}

export function generateAndroidProjectFiles(
  config: WebOsAppConfig,
  channels: StreamChannel[],
  epg: EpgProgram[],
): AndroidProjectFile[] {
  const pkg = sanitizeAndroidPackage(config.id);
  const pPath = pkgToPath(pkg);
  const verName = sanitizeVersion(config.version);
  const verCode = versionCodeFromSemver(config.version);
  const title = (config.title || 'Toffee TV').trim();
  const accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : '#F26422';
  const bg = /^#[0-9a-fA-F]{6}$/.test(config.bgColor) ? config.bgColor : '#0E1014';

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${title.replace(/"/g, '')}"
include(":app")
`;

  const rootBuildGradle = `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`;

  const gradleProps = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

  const appBuildGradle = `import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val keystoreProps = Properties()
val keystorePropsFile = rootProject.file("keystore.properties")
if (keystorePropsFile.exists()) {
    FileInputStream(keystorePropsFile).use { keystoreProps.load(it) }
}
val releaseStorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH") ?: keystoreProps.getProperty("storeFile")
val releaseStorePass: String? = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: keystoreProps.getProperty("storePassword")
val releaseKeyAlias: String? = System.getenv("ANDROID_KEY_ALIAS") ?: keystoreProps.getProperty("keyAlias")
val releaseKeyPass: String? = System.getenv("ANDROID_KEY_PASSWORD") ?: keystoreProps.getProperty("keyPassword")
val hasReleaseSigning = !releaseStorePath.isNullOrBlank() &&
    !releaseStorePass.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseKeyPass.isNullOrBlank()

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 24
        targetSdk = 35
        versionCode = ${verCode}
        versionName = "${verName}"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseStorePath!!)
                storePassword = releaseStorePass
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            isDebuggable = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        viewBinding = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Media3 ExoPlayer (native HLS + MP4 + adaptive bitrate)
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
}
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <!-- Optional TV/touchscreen flags so one APK installs on Phones, Tablets, Boxes & Android TV -->
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application
        android:allowBackup="true"
        android:banner="@drawable/tv_banner"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.Toffee"
        android:usesCleartextTraffic="true">

        <activity
            android:name=".ui.MainActivity"
            android:configChanges="keyboard|keyboardHidden|orientation|screenSize|uiMode"
            android:exported="true"
            android:launchMode="singleTop">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>
        </activity>

        <activity
            android:name=".ui.PlayerActivity"
            android:configChanges="keyboard|keyboardHidden|orientation|screenSize|smallestScreenSize|screenLayout"
            android:exported="false"
            android:screenOrientation="sensorLandscape"
            android:supportsPictureInPicture="true"
            android:theme="@style/Theme.Toffee.Fullscreen" />

    </application>
</manifest>
`;

  const colorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="bg_obsidian">${bg}</color>
    <color name="surface_card">#15181F</color>
    <color name="surface_elevated">#1C2029</color>
    <color name="accent_brand">${accent}</color>
    <color name="text_primary">#F4F5F7</color>
    <color name="text_secondary">#9BA3B4</color>
    <color name="stroke_subtle">#232833</color>
</resources>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${xmlEscape(title)}</string>
    <string name="sync_now">Sync GitHub</string>
    <string name="search_hint">Search channels, sports, movies…</string>
</resources>
`;

  const themesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Toffee" parent="Theme.AppCompat.NoActionBar">
        <item name="android:windowBackground">@color/bg_obsidian</item>
        <item name="android:statusBarColor">@color/bg_obsidian</item>
        <item name="android:navigationBarColor">@color/bg_obsidian</item>
        <item name="colorAccent">@color/accent_brand</item>
    </style>

    <style name="Theme.Toffee.Fullscreen" parent="Theme.Toffee">
        <item name="android:windowFullscreen">true</item>
        <item name="android:keepScreenOn">true</item>
    </style>
</resources>
`;

  const modelsKt = `package ${pkg}.data

data class ChannelItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val category: String,
    val kind: String,
    val url: String,
    val backupUrl: String = "",
    val subtitleUrl: String = "",
    val logoUrl: String = "",
    val channelNumber: Int = 1,
    val isLive: Boolean = true,
    val pinned: Boolean = false,
    val hidden: Boolean = false,
    val locked: Boolean = false,
    val enabled: Boolean = true
)

data class EpgItem(
    val id: String,
    val channelId: String,
    val title: String,
    val description: String,
    val start: Long,
    val end: Long
)

data class SyncResult(
    val updated: Int,
    val added: Int,
    val tokenApplied: Boolean,
    val message: String
)
`;

  const storeKt = `package ${pkg}.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class Store(private val ctx: Context) {
    private val prefs = ctx.getSharedPreferences("toffee_android_store", Context.MODE_PRIVATE)

    fun loadConfig(): JSONObject {
        val seed = ctx.assets.open("seed_config.json").bufferedReader().use { it.readText() }
        val base = JSONObject(seed)
        val overridesRaw = prefs.getString("config_overrides", null) ?: return base
        return try {
            val ov = JSONObject(overridesRaw)
            ov.keys().forEach { k -> base.put(k, ov.get(k)) }
            base
        } catch (_: Exception) {
            base
        }
    }

    fun saveConfigOverride(key: String, value: Any) {
        val ov = try {
            JSONObject(prefs.getString("config_overrides", "{}") ?: "{}")
        } catch (_: Exception) {
            JSONObject()
        }
        ov.put(key, value)
        prefs.edit().putString("config_overrides", ov.toString()).apply()
    }

    fun loadChannels(): MutableList<ChannelItem> {
        val saved = prefs.getString("channels_json", null)
        val raw = if (!saved.isNullOrBlank()) saved else {
            ctx.assets.open("seed_channels.json").bufferedReader().use { it.readText() }
        }
        val list = mutableListOf<ChannelItem>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val url = o.optString("url").trim()
                if (!url.startsWith("http", ignoreCase = true)) continue
                list.add(
                    ChannelItem(
                        id = o.optString("id", "ch_\${i + 1}"),
                        title = o.optString("title", "Channel \${i + 1}"),
                        subtitle = o.optString("subtitle", o.optString("category", "Live TV")),
                        category = o.optString("category", "Live TV"),
                        kind = o.optString("kind", if (url.substringBefore("?").endsWith(".mp4", true)) "mp4" else "hls"),
                        url = url,
                        backupUrl = o.optString("backupUrl", ""),
                        subtitleUrl = o.optString("subtitleUrl", ""),
                        logoUrl = o.optString("logoUrl", ""),
                        channelNumber = o.optInt("channelNumber", i + 1),
                        isLive = o.optBoolean("isLive", true),
                        pinned = o.optBoolean("pinned", false),
                        hidden = o.optBoolean("hidden", false),
                        locked = o.optBoolean("locked", false),
                        enabled = o.optBoolean("enabled", true)
                    )
                )
            }
        } catch (_: Exception) { }
        return list
    }

    fun saveChannels(list: List<ChannelItem>) {
        val arr = JSONArray()
        list.forEach { c ->
            arr.put(JSONObject().apply {
                put("id", c.id)
                put("title", c.title)
                put("subtitle", c.subtitle)
                put("category", c.category)
                put("kind", c.kind)
                put("url", c.url)
                put("backupUrl", c.backupUrl)
                put("subtitleUrl", c.subtitleUrl)
                put("logoUrl", c.logoUrl)
                put("channelNumber", c.channelNumber)
                put("isLive", c.isLive)
                put("pinned", c.pinned)
                put("hidden", c.hidden)
                put("locked", c.locked)
                put("enabled", c.enabled)
            })
        }
        prefs.edit().putString("channels_json", arr.toString()).apply()
    }

    fun favorites(): MutableSet<String> =
        (prefs.getStringSet("favorites", emptySet()) ?: emptySet()).toMutableSet()

    fun toggleFavorite(id: String): Boolean {
        val favs = favorites()
        val added = if (favs.contains(id)) {
            favs.remove(id); false
        } else {
            favs.add(id); true
        }
        prefs.edit().putStringSet("favorites", favs).apply()
        return added
    }

    fun getResumeSeconds(id: String): Long = prefs.getLong("resume_\$id", 0L)

    fun saveResumeSeconds(id: String, seconds: Long) {
        prefs.edit().putLong("resume_\$id", seconds.coerceAtLeast(0L)).apply()
    }

    fun getAutoSyncUrl(): String = loadConfig().optString("autoRefreshM3uUrl", "").trim()
    fun getAutoEpgUrl(): String = loadConfig().optString("autoRefreshEpgUrl", "").trim()
    fun getParentalPin(): String = loadConfig().optString("parentalPin", "0000").ifBlank { "0000" }
    fun getSyncIntervalMinutes(): Long = loadConfig().optLong("syncIntervalMinutes", 30L)
    fun isSyncOnError(): Boolean = loadConfig().optBoolean("syncOnError", true)
    fun isDataSaver(): Boolean = loadConfig().optBoolean("dataSaver", false)
    fun getLastSyncNote(): String = prefs.getString("last_sync_note", "") ?: ""

    fun setLastSyncNote(note: String) {
        prefs.edit().putString("last_sync_note", note).apply()
    }
}
`;

  const syncManagerKt = `package ${pkg}.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import ${pkg}.data.ChannelItem
import ${pkg}.data.Store
import ${pkg}.data.SyncResult
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

object SyncManager {
    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(18, TimeUnit.SECONDS)
        .build()

    fun normalizeGithubRawUrl(raw: String): String {
        val s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.startsWith("http://", true) && !s.startsWith("https://", true)) {
            if (Regex("^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+/.+").matches(s)) {
                return "https://raw.githubusercontent.com/" + s.trimStart('/')
            }
            return s
        }
        Regex("^https?://github\\\\.com/([^/]+)/([^/]+)/blob/(.+)\$", RegexOption.IGNORE_CASE)
            .find(s)?.let { m ->
                return "https://raw.githubusercontent.com/\${m.groupValues[1]}/\${m.groupValues[2]}/\${m.groupValues[3]}"
            }
        Regex("^https?://github\\\\.com/([^/]+)/([^/]+)/raw/(.+)\$", RegexOption.IGNORE_CASE)
            .find(s)?.let { m ->
                return "https://raw.githubusercontent.com/\${m.groupValues[1]}/\${m.groupValues[2]}/\${m.groupValues[3]}"
            }
        Regex("^https?://gist\\\\.github\\\\.com/([^/]+)/([a-f0-9]+)/?\$", RegexOption.IGNORE_CASE)
            .find(s)?.let { m ->
                return "https://gist.githubusercontent.com/\${m.groupValues[1]}/\${m.groupValues[2]}/raw"
            }
        return s
    }

    fun applyTokenToUrl(rawUrl: String, tokenInput: String): String {
        val clean = tokenInput.trim().trimStart('?', '&')
        if (clean.isEmpty()) return rawUrl
        val base = rawUrl.substringBefore("?")
        val qs = rawUrl.substringAfter("?", "")
        val pair = if (clean.contains("=")) clean else "token=" + URLEncoder.encode(clean, "UTF-8")
        val targetKey = pair.substringBefore("=").lowercase(Locale.ROOT)
        if (qs.isEmpty()) return "\$base?\$pair"
        var replaced = false
        val out = qs.split("&").filter { it.isNotEmpty() }.map { p ->
            if (p.substringBefore("=").lowercase(Locale.ROOT) == targetKey) {
                replaced = true
                pair
            } else p
        }.toMutableList()
        if (!replaced) out.add(pair)
        return "\$base?" + out.joinToString("&")
    }

    fun parseM3u(text: String, startNum: Int): List<ChannelItem> {
        val lines = text.replace("\\r\\n", "\\n").replace("\\r", "\\n").split("\\n")
        val list = mutableListOf<ChannelItem>()
        var pendingTitle = ""
        var pendingGroup = "Live TV"
        var pendingLogo = ""
        var pendingId = ""
        var num = startNum
        for (rawLine in lines) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            if (line.startsWith("#EXTINF", ignoreCase = true)) {
                pendingGroup = Regex("group-title=\\"([^\\"]+)\\"", RegexOption.IGNORE_CASE)
                    .find(line)?.groupValues?.get(1)?.trim() ?: "Live TV"
                pendingLogo = Regex("tvg-logo=\\"([^\\"]+)\\"", RegexOption.IGNORE_CASE)
                    .find(line)?.groupValues?.get(1)?.trim() ?: ""
                pendingId = Regex("tvg-id=\\"([^\\"]+)\\"", RegexOption.IGNORE_CASE)
                    .find(line)?.groupValues?.get(1)?.trim() ?: ""
                pendingTitle = line.substringAfterLast(",", "").trim().ifEmpty { "Channel \$num" }
            } else if (line.startsWith("http://", true) || line.startsWith("https://", true)) {
                val basePath = line.lowercase(Locale.ROOT).substringBefore("?")
                val kind = if (basePath.endsWith(".mp4") || basePath.endsWith(".webm")) "mp4" else "hls"
                val title = pendingTitle.ifEmpty { "Channel \$num" }
                val stableId = pendingId.ifEmpty {
                    title.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+"), "-").trim('-')
                        .ifEmpty { "m3u-\$num" }
                }
                list.add(
                    ChannelItem(
                        id = stableId,
                        title = title,
                        subtitle = "\$pendingGroup · Synced",
                        category = pendingGroup,
                        kind = kind,
                        url = line,
                        logoUrl = pendingLogo,
                        channelNumber = num++,
                        isLive = kind == "hls" && !pendingGroup.contains("movie", true)
                    )
                )
                pendingTitle = ""
                pendingGroup = "Live TV"
                pendingLogo = ""
                pendingId = ""
            }
        }
        return list
    }

    fun syncNow(ctx: Context, urlOverride: String? = null): SyncResult {
        val store = Store(ctx)
        val rawInput = (urlOverride ?: store.getAutoSyncUrl()).trim()
        val rawUrl = normalizeGithubRawUrl(rawInput)
        if (!rawUrl.startsWith("http", true)) {
            return SyncResult(0, 0, false, "Set a valid GitHub raw/blob URL first.")
        }
        val sep = if (rawUrl.contains("?")) "&" else "?"
        val req = Request.Builder()
            .url("\$rawUrl\${sep}_sync=\${System.currentTimeMillis()}")
            .header("Cache-Control", "no-cache")
            .build()

        val bodyText = client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                return SyncResult(0, 0, false, "GitHub sync HTTP \${resp.code}")
            }
            resp.body?.string()?.trim() ?: ""
        }
        if (bodyText.isEmpty()) return SyncResult(0, 0, false, "Empty GitHub response.")

        val existing = store.loadChannels()
        val incoming = mutableListOf<ChannelItem>()
        var tokenApplied = false

        try {
            if (bodyText.startsWith("{") || bodyText.startsWith("[")) {
                if (bodyText.startsWith("[")) {
                    val arr = JSONArray(bodyText)
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        parseJsonChannel(o, i + 1, "")?.let { incoming.add(it) }
                    }
                } else {
                    val obj = JSONObject(bodyText)
                    val gTok = obj.optString("streamToken", obj.optString("token", "")).trim()
                    tokenApplied = gTok.isNotEmpty()
                    val arr = obj.optJSONArray("channels")
                    if (arr != null && arr.length() > 0) {
                        for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            parseJsonChannel(o, i + 1, gTok)?.let { incoming.add(it) }
                        }
                    } else if (tokenApplied) {
                        existing.forEach { ch ->
                            incoming.add(
                                ch.copy(
                                    url = applyTokenToUrl(ch.url, gTok),
                                    backupUrl = if (ch.backupUrl.isNotEmpty()) applyTokenToUrl(ch.backupUrl, gTok) else ""
                                )
                            )
                        }
                    }
                }
            } else {
                incoming.addAll(parseM3u(bodyText, existing.size + 1))
            }
        } catch (e: Exception) {
            return SyncResult(0, 0, false, "Parse error: \${e.message}")
        }

        if (incoming.isEmpty()) {
            return SyncResult(0, 0, false, "No valid streams or token found.")
        }

        // In-place merge preserving user pinned/hidden/locked/channelNumber preferences
        var updated = 0
        var added = 0
        val merged = existing.toMutableList()
        for (inc in incoming) {
            val idx = merged.indexOfFirst {
                it.id.equals(inc.id, true) || it.title.trim().equals(inc.title.trim(), true)
            }
            if (idx >= 0) {
                val prev = merged[idx]
                if (prev.url != inc.url || prev.backupUrl != inc.backupUrl) updated++
                merged[idx] = prev.copy(
                    url = inc.url,
                    backupUrl = inc.backupUrl.ifEmpty { prev.backupUrl },
                    subtitleUrl = inc.subtitleUrl.ifEmpty { prev.subtitleUrl },
                    logoUrl = inc.logoUrl.ifEmpty { prev.logoUrl },
                    category = inc.category.ifEmpty { prev.category },
                    kind = inc.kind.ifEmpty { prev.kind }
                )
            } else {
                merged.add(inc.copy(channelNumber = merged.size + 1))
                added++
            }
        }
        store.saveChannels(merged)
        val ts = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
        val note = "Synced \$ts · \$updated updated, \$added added" + if (tokenApplied) " (token refreshed)" else ""
        store.setLastSyncNote(note)
        return SyncResult(updated, added, tokenApplied, note)
    }

    private fun parseJsonChannel(o: JSONObject, num: Int, globalToken: String): ChannelItem? {
        val rawUrl = o.optString("url").trim()
        if (!rawUrl.startsWith("http", true)) return null
        val url = if (globalToken.isNotEmpty()) applyTokenToUrl(rawUrl, globalToken) else rawUrl
        val rawBackup = o.optString("backupUrl").trim()
        val backup = if (rawBackup.startsWith("http", true)) {
            if (globalToken.isNotEmpty()) applyTokenToUrl(rawBackup, globalToken) else rawBackup
        } else ""
        val title = o.optString("title", "Channel \$num").trim().ifEmpty { "Channel \$num" }
        val id = o.optString("id").trim().ifEmpty {
            title.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "sync-\$num" }
        }
        val cat = o.optString("category", "Live TV")
        val kind = o.optString("kind", if (url.substringBefore("?").endsWith(".mp4", true)) "mp4" else "hls")
        return ChannelItem(
            id = id,
            title = title,
            subtitle = o.optString("subtitle", "\$cat · Synced"),
            category = cat,
            kind = kind,
            url = url,
            backupUrl = backup,
            subtitleUrl = o.optString("subtitleUrl", ""),
            logoUrl = o.optString("logoUrl", ""),
            channelNumber = o.optInt("channelNumber", num),
            isLive = o.optBoolean("isLive", kind == "hls")
        )
    }

    fun schedulePeriodic(ctx: Context) {
        val store = Store(ctx)
        val interval = store.getSyncIntervalMinutes()
        if (interval <= 0L || store.getAutoSyncUrl().isEmpty()) {
            WorkManager.getInstance(ctx).cancelUniqueWork("github_auto_sync")
            return
        }
        val req = PeriodicWorkRequestBuilder<SyncWorker>(interval.coerceAtLeast(15L), TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
            "github_auto_sync",
            ExistingPeriodicWorkPolicy.UPDATE,
            req
        )
    }
}

class SyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        return try {
            SyncManager.syncNow(applicationContext)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
`;

  const mainActivityKt = `package ${pkg}.ui

import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import ${pkg}.R
import ${pkg}.data.ChannelItem
import ${pkg}.data.Store
import ${pkg}.sync.SyncManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Adaptive Android Phone + Android TV (D-pad / Leanback) hub.
 * Zero external browser redirects — all playback happens inside PlayerActivity (Media3 ExoPlayer).
 */
class MainActivity : AppCompatActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var store: Store
    private lateinit var recycler: RecyclerView
    private lateinit var statusLine: TextView
    private lateinit var searchBox: EditText
    private var allChannels: MutableList<ChannelItem> = mutableListOf()
    private var activeFilter: String = "All"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        allChannels = store.loadChannels()

        val bg = ContextCompat.getColor(this, R.color.bg_obsidian)
        val surface = ContextCompat.getColor(this, R.color.surface_card)
        val accent = ContextCompat.getColor(this, R.color.accent_brand)
        val textPrimary = ContextCompat.getColor(this, R.color.text_primary)
        val textSecondary = ContextCompat.getColor(this, R.color.text_secondary)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
            setPadding(dp(16), dp(14), dp(16), dp(12))
        }

        // Top Bar
        val topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleView = TextView(this).apply {
            text = store.loadConfig().optString("title", getString(R.string.app_name))
            setTextColor(textPrimary)
            textSize = 22f
            setTypeface(typeface, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val syncBtn = Button(this).apply {
            text = getString(R.string.sync_now)
            setTextColor(Color.WHITE)
            background = pill(accent, dp(8))
            isFocusable = true
            setPadding(dp(14), dp(6), dp(14), dp(6))
            setOnClickListener { runSync(showPromptIfEmpty = true) }
        }
        topBar.addView(titleView)
        topBar.addView(syncBtn)
        root.addView(topBar)

        statusLine = TextView(this).apply {
            text = store.getLastSyncNote().ifBlank { "Ready · \${allChannels.size} channels · Zero external links" }
            setTextColor(textSecondary)
            textSize = 12f
            setPadding(0, dp(4), 0, dp(10))
        }
        root.addView(statusLine)

        searchBox = EditText(this).apply {
            hint = getString(R.string.search_hint)
            setHintTextColor(textSecondary)
            setTextColor(textPrimary)
            background = pill(surface, dp(8))
            setPadding(dp(12), dp(10), dp(12), dp(10))
            isSingleLine = true
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { applyFilter() }
                override fun afterTextChanged(s: Editable?) {}
            })
        }
        root.addView(searchBox, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(10)
        })

        // Filter row (D-pad focusable chips)
        val filterScroll = android.widget.HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
        }
        val filterRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val filters = listOf("All", "Live TV", "Sports", "Movies", "News", "Kids", "Favorites")
        filters.forEach { cat ->
            val btn = Button(this).apply {
                text = cat
                isAllCaps = false
                textSize = 13f
                setTextColor(if (cat == activeFilter) Color.WHITE else textSecondary)
                background = pill(if (cat == activeFilter) accent else surface, dp(8))
                isFocusable = true
                setPadding(dp(12), dp(6), dp(12), dp(6))
                setOnClickListener {
                    activeFilter = cat
                    for (i in 0 until filterRow.childCount) {
                        val b = filterRow.getChildAt(i) as Button
                        val on = b.text.toString() == activeFilter
                        b.background = pill(if (on) accent else surface, dp(8))
                        b.setTextColor(if (on) Color.WHITE else textSecondary)
                    }
                    applyFilter()
                }
            }
            filterRow.addView(btn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(38)).apply {
                rightMargin = dp(8)
            })
        }
        filterScroll.addView(filterRow)
        root.addView(filterScroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            bottomMargin = dp(10)
        })

        recycler = RecyclerView(this).apply {
            layoutManager = LinearLayoutManager(this@MainActivity)
        }
        root.addView(recycler, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)

        applyFilter()
        SyncManager.schedulePeriodic(this)
        if (store.getAutoSyncUrl().isNotEmpty()) {
            runSync(showPromptIfEmpty = false)
        }
    }

    private fun applyFilter() {
        val q = searchBox.text.toString().trim().lowercase()
        val favs = store.favorites()
        val filtered = allChannels.filter { c ->
            if (!c.enabled || c.hidden) return@filter false
            val matchCat = when (activeFilter) {
                "All" -> true
                "Favorites" -> favs.contains(c.id)
                else -> c.category.equals(activeFilter, ignoreCase = true)
            }
            val matchQ = q.isEmpty() || c.title.lowercase().contains(q) || c.category.lowercase().contains(q)
            matchCat && matchQ
        }.sortedByDescending { it.pinned }
        recycler.adapter = ChannelAdapter(filtered, favs, onPlay = { openWithPinGuard(it) }, onFav = {
            val added = store.toggleFavorite(it.id)
            Toast.makeText(this, if (added) "Added to favorites" else "Removed from favorites", Toast.LENGTH_SHORT).show()
            applyFilter()
        })
    }

    private fun openWithPinGuard(ch: ChannelItem) {
        if (!ch.locked) {
            launchPlayer(ch)
            return
        }
        val input = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
            hint = "4-digit PIN"
        }
        AlertDialog.Builder(this)
            .setTitle("Locked: \${ch.title}")
            .setView(input)
            .setPositiveButton("Unlock") { _, _ ->
                if (input.text.toString() == store.getParentalPin()) {
                    launchPlayer(ch)
                } else {
                    Toast.makeText(this, "Wrong PIN", Toast.LENGTH_SHORT).show()
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun launchPlayer(ch: ChannelItem) {
        val intent = Intent(this, PlayerActivity::class.java).apply {
            putExtra("channel_id", ch.id)
        }
        startActivity(intent)
    }

    private fun runSync(showPromptIfEmpty: Boolean) {
        val currentUrl = store.getAutoSyncUrl()
        if (currentUrl.isEmpty()) {
            if (!showPromptIfEmpty) return
            val input = EditText(this).apply {
                hint = "owner/repo/main/playlist.m3u or raw URL"
            }
            AlertDialog.Builder(this)
                .setTitle("GitHub Auto-Sync URL")
                .setMessage("Enter a public GitHub .m3u playlist or JSON { token, channels } URL.")
                .setView(input)
                .setPositiveButton("Save & Sync") { _, _ ->
                    val v = input.text.toString().trim()
                    if (v.isNotEmpty()) {
                        store.saveConfigOverride("autoRefreshM3uUrl", v)
                        SyncManager.schedulePeriodic(this)
                        runSync(false)
                    }
                }
                .setNegativeButton("Cancel", null)
                .show()
            return
        }
        statusLine.text = "Syncing from GitHub…"
        scope.launch {
            val res = withContext(Dispatchers.IO) { SyncManager.syncNow(this@MainActivity, currentUrl) }
            allChannels = store.loadChannels()
            statusLine.text = res.message
            applyFilter()
        }
    }

    private fun pill(color: Int, radiusPx: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = radiusPx.toFloat()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}

private class ChannelAdapter(
    private val items: List<ChannelItem>,
    private val favs: Set<String>,
    private val onPlay: (ChannelItem) -> Unit,
    private val onFav: (ChannelItem) -> Unit
) : RecyclerView.Adapter<ChannelAdapter.VH>() {

    class VH(val root: LinearLayout, val title: TextView, val meta: TextView, val favBtn: TextView) : RecyclerView.ViewHolder(root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
        val ctx = parent.context
        val d = ctx.resources.displayMetrics.density
        val surface = ContextCompat.getColor(ctx, R.color.surface_card)
        val accent = ContextCompat.getColor(ctx, R.color.accent_brand)
        val card = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            isFocusable = true
            isClickable = true
            background = GradientDrawable().apply { setColor(surface); cornerRadius = 10f * d }
            setPadding((14 * d).toInt(), (12 * d).toInt(), (14 * d).toInt(), (12 * d).toInt())
            layoutParams = ViewGroup.MarginLayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = (8 * d).toInt()
            }
            setOnFocusChangeListener { v, hasFocus ->
                (v.background as? GradientDrawable)?.setStroke(
                    if (hasFocus) (2 * d).toInt() else 0,
                    if (hasFocus) accent else Color.TRANSPARENT
                )
            }
        }
        val textCol = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val title = TextView(ctx).apply {
            setTextColor(ContextCompat.getColor(ctx, R.color.text_primary))
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
        }
        val meta = TextView(ctx).apply {
            setTextColor(ContextCompat.getColor(ctx, R.color.text_secondary))
            textSize = 12f
        }
        textCol.addView(title)
        textCol.addView(meta)
        val favBtn = TextView(ctx).apply {
            textSize = 18f
            setPadding((10 * d).toInt(), (4 * d).toInt(), (6 * d).toInt(), (4 * d).toInt())
            isFocusable = true
        }
        card.addView(textCol)
        card.addView(favBtn)
        return VH(card, title, meta, favBtn)
    }

    override fun onBindViewHolder(holder: VH, position: Int) {
        val ch = items[position]
        val isFav = favs.contains(ch.id)
        val lock = if (ch.locked) " [PIN]" else ""
        val pin = if (ch.pinned) "★ " else ""
        holder.title.text = "\$pin\${ch.channelNumber}. \${ch.title}\$lock"
        holder.meta.text = "\${ch.category} · \${ch.kind.uppercase()} · " + (if (ch.isLive) "LIVE" else "VOD")
        holder.favBtn.text = if (isFav) "♥" else "♡"
        holder.favBtn.setTextColor(if (isFav) ContextCompat.getColor(holder.root.context, R.color.accent_brand) else ContextCompat.getColor(holder.root.context, R.color.text_secondary))
        holder.root.setOnClickListener { onPlay(ch) }
        holder.favBtn.setOnClickListener { onFav(ch) }
    }

    override fun getItemCount(): Int = items.size
}
`;

  const playerActivityKt = `package ${pkg}.ui

import android.app.PictureInPictureParams
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import ${pkg}.data.ChannelItem
import ${pkg}.data.Store
import ${pkg}.sync.SyncManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Full-screen Media3 ExoPlayer supporting HLS/MP4, Data Saver bitrate cap,
 * D-pad channel zapping, resume position, backup failover, and automatic
 * GitHub token refresh on fatal stream errors.
 */
class PlayerActivity : AppCompatActivity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var store: Store
    private lateinit var playerView: PlayerView
    private lateinit var titleBadge: TextView
    private var player: ExoPlayer? = null
    private var channels: List<ChannelItem> = emptyList()
    private var currentIdx = 0
    private var triedResync = false
    private var triedBackup = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        channels = store.loadChannels().filter { it.enabled && !it.hidden }
        val startId = intent.getStringExtra("channel_id")
        currentIdx = channels.indexOfFirst { it.id == startId }.coerceAtLeast(0)

        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        playerView = PlayerView(this).apply {
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            useController = true
        }
        titleBadge = TextView(this).apply {
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(140, 14, 16, 20))
            setPadding(24, 12, 24, 12)
            textSize = 14f
        }
        root.addView(playerView)
        root.addView(titleBadge, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.START).apply {
            setMargins(28, 28, 28, 28)
        })
        setContentView(root)

        initPlayer()
        if (channels.isNotEmpty()) playChannel(currentIdx, useBackup = false)
    }

    private fun initPlayer() {
        val exo = ExoPlayer.Builder(this).build()
        if (store.isDataSaver()) {
            val params: TrackSelectionParameters = exo.trackSelectionParameters.buildUpon()
                .setMaxVideoBitrate(1_400_000)
                .build()
            exo.trackSelectionParameters = params
        }
        exo.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                val ch = channels.getOrNull(currentIdx) ?: return
                if (!triedResync && store.isSyncOnError() && store.getAutoSyncUrl().isNotEmpty()) {
                    triedResync = true
                    titleBadge.text = "\${ch.title} · Refreshing token from GitHub…"
                    scope.launch {
                        val res = withContext(Dispatchers.IO) { SyncManager.syncNow(this@PlayerActivity) }
                        if (res.updated > 0 || res.tokenApplied) {
                            channels = store.loadChannels().filter { it.enabled && !it.hidden }
                            val refreshedIdx = channels.indexOfFirst { it.id == ch.id }.coerceAtLeast(0)
                            currentIdx = refreshedIdx
                            playChannel(currentIdx, useBackup = false)
                        } else if (!triedBackup && ch.backupUrl.isNotEmpty()) {
                            triedBackup = true
                            playChannel(currentIdx, useBackup = true)
                        } else {
                            Toast.makeText(this@PlayerActivity, "Stream unavailable", Toast.LENGTH_SHORT).show()
                        }
                    }
                } else if (!triedBackup && ch.backupUrl.isNotEmpty()) {
                    triedBackup = true
                    playChannel(currentIdx, useBackup = true)
                } else {
                    titleBadge.text = "\${ch.title} · Playback error"
                }
            }
        })
        player = exo
        playerView.player = exo
    }

    private fun playChannel(index: Int, useBackup: Boolean) {
        if (channels.isEmpty()) return
        currentIdx = (index + channels.size) % channels.size
        val ch = channels[currentIdx]
        if (!useBackup) {
            triedResync = false
            triedBackup = false
        }
        val url = if (useBackup && ch.backupUrl.isNotEmpty()) ch.backupUrl else ch.url
        titleBadge.text = "\${ch.channelNumber}. \${ch.title}" + if (useBackup) " (Backup)" else ""
        val exo = player ?: return
        exo.setMediaItem(MediaItem.fromUri(Uri.parse(url)))
        exo.prepare()
        if (!ch.isLive) {
            val savedSec = store.getResumeSeconds(ch.id)
            if (savedSec > 5L) exo.seekTo(savedSec * 1000L)
        }
        exo.playWhenReady = true
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_DPAD_UP -> {
                playChannel(currentIdx + 1, false); return true
            }
            KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_DPAD_DOWN -> {
                playChannel(currentIdx - 1, false); return true
            }
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                player?.let { it.seekTo(it.currentPosition + 15_000L) }; return true
            }
            KeyEvent.KEYCODE_MEDIA_REWIND -> {
                player?.let { it.seekTo((it.currentPosition - 15_000L).coerceAtLeast(0L)) }; return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && player?.isPlaying == true) {
            try {
                enterPictureInPictureMode(
                    PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9)).build()
                )
            } catch (_: Exception) { }
        }
    }

    override fun onPause() {
        super.onPause()
        val ch = channels.getOrNull(currentIdx)
        val posSec = (player?.currentPosition ?: 0L) / 1000L
        if (ch != null && !ch.isLive && posSec > 5L) store.saveResumeSeconds(ch.id, posSec)
    }

    override fun onDestroy() {
        scope.cancel()
        player?.release()
        player = null
        super.onDestroy()
    }
}
`;

  const proguardRules = `# Keep app models & sync workers for R8 release builds
-keep class ${pkg}.data.** { *; }
-keep class ${pkg}.sync.** { *; }

# AndroidX WorkManager
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Media3 ExoPlayer & HLS
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

# OkHttp & Kotlin Coroutines (prevent R8 missing-class errors for optional TLS providers)
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn java.lang.invoke.**
-dontwarn javax.annotation.**
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keep class kotlin.Metadata { *; }
`;

  const keystorePropsExample = `# Copy this file to keystore.properties (do NOT commit keystore.properties or .jks to public GitHub)
storeFile=release.jks
storePassword=CHANGE_ME_STORE_PASSWORD
keyAlias=toffee_release
keyPassword=CHANGE_ME_KEY_PASSWORD
`;

  const githubActionYml = `name: Build Signed Release APK

on:
  push:
    branches: [ main, master ]
    tags: [ 'v*' ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  release-apk:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Setup Gradle 8.10.2
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.10.2"

      - name: Install Android SDK packages
        shell: bash
        run: |
          { yes || true; } | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses || true
          "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --install "platform-tools" "platforms;android-35" "build-tools;35.0.0"

      - name: Prepare Release Keystore
        shell: bash
        env:
          KEYSTORE_BASE64: \${{ secrets.KEYSTORE_BASE64 }}
          KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}
        run: |
          KEYSTORE_PATH="$RUNNER_TEMP/release.jks"
          if [ -n "$KEYSTORE_BASE64" ] && [ -n "$KEYSTORE_PASSWORD" ] && [ -n "$KEY_ALIAS" ]; then
            echo "Using permanent release keystore from GitHub Secrets."
            echo "$KEYSTORE_BASE64" | base64 -d > "$KEYSTORE_PATH"
            echo "ANDROID_KEYSTORE_PATH=$KEYSTORE_PATH" >> "$GITHUB_ENV"
            echo "ANDROID_KEYSTORE_PASSWORD=$KEYSTORE_PASSWORD" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_ALIAS=$KEY_ALIAS" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_PASSWORD=\${KEY_PASSWORD:-$KEYSTORE_PASSWORD}" >> "$GITHUB_ENV"
          else
            echo "No keystore secrets found — generating a fresh release signing key for this build."
            TEMP_PASS="$(openssl rand -hex 24)"
            keytool -genkeypair -v -keystore "$KEYSTORE_PATH" -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias toffee_release -storepass "$TEMP_PASS" -keypass "$TEMP_PASS" -dname "CN=${title.replace(/"/g, '')},O=Personal,C=BD"
            echo "ANDROID_KEYSTORE_PATH=$KEYSTORE_PATH" >> "$GITHUB_ENV"
            echo "ANDROID_KEYSTORE_PASSWORD=$TEMP_PASS" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_ALIAS=toffee_release" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_PASSWORD=$TEMP_PASS" >> "$GITHUB_ENV"
          fi

      - name: Build Signed Release APK
        run: gradle assembleRelease --no-daemon --stacktrace

      - name: Verify APK Signature
        shell: bash
        run: |
          APK="app/build/outputs/apk/release/app-release.apk"
          test -s "$APK"
          ls -lh "$APK"
          APKSIGNER="$(find "$ANDROID_HOME/build-tools" -name apksigner 2>/dev/null | sort -V | tail -n 1)"
          if [ -n "$APKSIGNER" ]; then "$APKSIGNER" verify --verbose "$APK"; fi

      - name: Upload Signed Release APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${pkg.replace(/\./g, '-')}-release-apk-v${verName}
          path: app/build/outputs/apk/release/app-release.apk
          if-no-files-found: error

      - name: Publish GitHub Release on Tag Push
        if: startsWith(github.ref, 'refs/tags/v')
        uses: softprops/action-gh-release@v2
        with:
          files: app/build/outputs/apk/release/app-release.apk
`;

  const seedConfig = JSON.stringify(
    {
      id: pkg,
      title,
      version: verName,
      accentColor: accent,
      bgColor: bg,
      language: config.language,
      parentalPin: config.parentalPin || '0000',
      dataSaver: config.dataSaver,
      autoRefreshM3uUrl: config.autoRefreshM3uUrl || '',
      autoRefreshEpgUrl: config.autoRefreshEpgUrl || '',
      syncIntervalMinutes: config.syncIntervalMinutes,
      syncOnError: config.syncOnError,
    },
    null,
    2,
  );

  const seedChannels = JSON.stringify(
    channels.map((c, idx) => ({
      id: c.id,
      title: c.title,
      subtitle: c.subtitle,
      category: c.category,
      kind: c.kind,
      url: c.url,
      backupUrl: c.backupUrl || '',
      subtitleUrl: c.subtitleUrl || '',
      logoUrl: c.logoUrl || '',
      channelNumber: c.channelNumber || idx + 1,
      isLive: c.isLive !== false,
      pinned: Boolean(c.pinned),
      hidden: Boolean(c.hidden),
      locked: Boolean(c.locked),
      enabled: c.enabled !== false,
    })),
    null,
    2,
  );

  const seedEpg = JSON.stringify(epg, null, 2);

  const readmeMd = `# ${title} — Android & Android TV Project (v${verName})

Package ID: \`${pkg}\`  
Targets: **Android Phones, Tablets, TV Boxes & Android TV** (single APK, \`minSdk 24\`, \`targetSdk 35\`).  
Engine: **Kotlin + Media3 ExoPlayer (HLS / MP4) + OkHttp + WorkManager**.  
Security: **Zero external browser redirects** — all playback happens inside \`PlayerActivity\`.

## Option 1 — Build Signed Release APK Automatically on GitHub (No Android Studio Needed)
1. Unzip this archive and upload all files to a GitHub repository.
2. Open the **Actions** tab → run **Build Signed Release APK** (also runs automatically on push to \`main\` or \`v*\` tag).
3. Download **${pkg.replace(/\./g, '-')}-release-apk-v${verName}** and install \`app-release.apk\` (R8-minified, resource-shrunk, signed) on your Android phone or Android TV.

### Optional: Permanent Signing Key (for seamless in-place updates)
By default, GitHub Actions signs with a fresh release key if no secrets are configured. To keep the **same signature** across every future update:
1. Generate a key once locally:
   \`\`\`bash
   keytool -genkeypair -v -keystore release.jks -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias toffee_release
   base64 -w 0 release.jks
   \`\`\`
2. Add 4 repository secrets in **GitHub → Settings → Secrets and variables → Actions**:
   - \`KEYSTORE_BASE64\` (base64 text of \`release.jks\`)
   - \`KEYSTORE_PASSWORD\`
   - \`KEY_ALIAS\` (e.g. \`toffee_release\`)
   - \`KEY_PASSWORD\`

## Option 2 — Build Signed Release APK in Android Studio
1. Open the unzipped folder in **Android Studio Ladybug+**.
2. Click **Build → Generate Signed App Bundle / APK → APK → release**.
   (Or copy \`keystore.properties.example\` to \`keystore.properties\` and run \`gradle assembleRelease\`.)

## GitHub Auto-Sync (Playlists & Tokens)
- Pre-configured URL: \`${config.autoRefreshM3uUrl || '(not set — configure inside app or Studio)'}\`
- Supports public GitHub raw/blob/gist URLs and \`owner/repo/branch/file\` shorthand.
- Accepts \`.m3u\` playlists or JSON \`{ "token": "...", "channels": [...] }\` manifests.
- Refreshes automatically on boot, via WorkManager every **${config.syncIntervalMinutes} min**, and on ExoPlayer stream error.
`;

  return [
    {
      path: 'AndroidManifest.xml',
      zipPath: 'app/src/main/AndroidManifest.xml',
      label: 'AndroidManifest.xml',
      language: 'html',
      content: manifestXml,
      description: 'Declares Phone + Android TV (LEANBACK_LAUNCHER), internet permissions, and in-app player.',
    },
    {
      path: 'MainActivity.kt',
      zipPath: `app/src/main/java/${pPath}/ui/MainActivity.kt`,
      label: 'MainActivity.kt',
      language: 'text',
      content: mainActivityKt,
      description: 'Adaptive touch + D-pad channel hub with search, categories, favorites, PIN lock & GitHub sync.',
    },
    {
      path: 'PlayerActivity.kt',
      zipPath: `app/src/main/java/${pPath}/ui/PlayerActivity.kt`,
      label: 'PlayerActivity.kt',
      language: 'text',
      content: playerActivityKt,
      description: 'Media3 ExoPlayer with HLS/MP4, Data Saver, PiP, D-pad zapping, failover & auto token refresh.',
    },
    {
      path: 'SyncManager.kt',
      zipPath: `app/src/main/java/${pPath}/sync/SyncManager.kt`,
      label: 'SyncManager.kt',
      language: 'text',
      content: syncManagerKt,
      description: 'GitHub Auto-Sync engine (raw/blob/gist/shorthand, M3U, JSON token manifests & WorkManager).',
    },
    {
      path: 'Store.kt',
      zipPath: `app/src/main/java/${pPath}/data/Store.kt`,
      label: 'Store.kt',
      language: 'text',
      content: storeKt,
      description: 'Local SharedPreferences persistence for channels, favorites, resume timestamps & sync state.',
    },
    {
      path: 'Models.kt',
      zipPath: `app/src/main/java/${pPath}/data/Models.kt`,
      label: 'Models.kt',
      language: 'text',
      content: modelsKt,
      description: 'Data models shared across hub, player, and GitHub auto-sync.',
    },
    {
      path: 'build-apk.yml',
      zipPath: '.github/workflows/build-apk.yml',
      label: 'build-apk.yml',
      language: 'text',
      content: githubActionYml,
      description: 'GitHub Actions workflow compiling, signing & verifying app-release.apk automatically.',
    },
    {
      path: 'app/build.gradle.kts',
      zipPath: 'app/build.gradle.kts',
      label: 'app/build.gradle.kts',
      language: 'text',
      content: appBuildGradle,
      description: 'Gradle module config with release signing, R8 minify, resource shrinking & Media3 ExoPlayer.',
    },
    {
      path: 'proguard-rules.pro',
      zipPath: 'app/proguard-rules.pro',
      label: 'proguard-rules.pro',
      language: 'text',
      content: proguardRules,
      description: 'R8 / ProGuard keep rules for Media3 ExoPlayer, OkHttp, WorkManager & sync models.',
    },
    {
      path: 'keystore.properties.example',
      zipPath: 'keystore.properties.example',
      label: 'keystore.properties.example',
      language: 'text',
      content: keystorePropsExample,
      description: 'Template for local release signing credentials (never commit real secrets).',
    },
    {
      path: 'seed_channels.json',
      zipPath: 'app/src/main/assets/seed_channels.json',
      label: 'seed_channels.json',
      language: 'json',
      content: seedChannels,
      description: 'Pre-bundled channels exported straight from your Studio lineup.',
    },
    {
      path: 'seed_config.json',
      zipPath: 'app/src/main/assets/seed_config.json',
      label: 'seed_config.json',
      language: 'json',
      content: seedConfig,
      description: 'App branding, parental PIN, Data Saver, and GitHub Auto-Sync defaults.',
    },
    {
      path: 'seed_epg.json',
      zipPath: 'app/src/main/assets/seed_epg.json',
      label: 'seed_epg.json',
      language: 'json',
      content: seedEpg,
      description: 'Bundled EPG schedule snapshot.',
    },
    {
      path: 'README_ANDROID.md',
      zipPath: 'README_ANDROID.md',
      label: 'README_ANDROID.md',
      language: 'markdown',
      content: readmeMd,
      description: 'Build instructions for GitHub Actions APK and Android Studio.',
    },
    {
      path: 'settings.gradle.kts',
      zipPath: 'settings.gradle.kts',
      label: 'settings.gradle.kts',
      language: 'text',
      content: settingsGradle,
      description: 'Gradle root settings.',
    },
    {
      path: 'build.gradle.kts',
      zipPath: 'build.gradle.kts',
      label: 'build.gradle.kts',
      language: 'text',
      content: rootBuildGradle,
      description: 'Root AGP & Kotlin plugin declarations.',
    },
    {
      path: 'gradle.properties',
      zipPath: 'gradle.properties',
      label: 'gradle.properties',
      language: 'text',
      content: gradleProps,
      description: 'JVM & AndroidX flags.',
    },
    {
      path: 'colors.xml',
      zipPath: 'app/src/main/res/values/colors.xml',
      label: 'colors.xml',
      language: 'html',
      content: colorsXml,
      description: 'Theme palette matching your studio accent & background.',
    },
    {
      path: 'strings.xml',
      zipPath: 'app/src/main/res/values/strings.xml',
      label: 'strings.xml',
      language: 'html',
      content: stringsXml,
      description: 'App display name & UI labels.',
    },
    {
      path: 'themes.xml',
      zipPath: 'app/src/main/res/values/themes.xml',
      label: 'themes.xml',
      language: 'html',
      content: themesXml,
      description: 'Dark cinema AppCompat + fullscreen player themes.',
    },
  ];
}
