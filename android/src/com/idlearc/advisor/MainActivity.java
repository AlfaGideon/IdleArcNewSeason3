package com.idlearc.advisor;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * WebView-обёртка офлайн-PWA «IdleArc S3 Советник».
 * Контент: file:///android_asset/www/ (бандл из репозитория).
 * OTA: при запуске сверяет releases/ota-manifest.json на GitHub raw
 * и предлагает обновление, если versionCode новее.
 */
public class MainActivity extends Activity {
    // Версию обновляет CI (apk-release.yml подставляет VERSION_CODE/VERSION_NAME).
    public static final int VERSION_CODE = 1;
    public static final String VERSION_NAME = "1.0.0";
    public static final String OTA_MANIFEST_URL =
            "https://github.com/AlfaGideon/IdleArcNewSeason3/releases/latest/download/ota-manifest.json";

    private WebView web;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage приложения (язык, сборки, токен)
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMediaPlaybackRequiresUserGesture(false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                String host = uri.getHost() == null ? "" : uri.getHost();
                // Внутри приложения — только локальный бандл; наружу — системный браузер.
                if ("idlearc.com".equals(host) || "www.idlearc.com".equals(host)) {
                    Intent i = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(i);
                    return true;
                }
                return false;
            }
        });
        web.loadUrl("file:///android_asset/www/index.html");
        handler.postDelayed(this::checkOta, 2500);
    }

    /** Фоновая проверка манифеста OTA; молча игнорирует любые ошибки сети. */
    private void checkOta() {
        new Thread(() -> {
            try {
                URL url = new URL(OTA_MANIFEST_URL);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("Accept", "application/json");
                int code = conn.getResponseCode();
                if (code != 200) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                }
                String body = sb.toString();
                int vc = jsonInt(body, "versionCode", -1);
                final String urlApk = jsonStr(body, "url", "");
                final String notes = jsonStr(body, "notes", "");
                final String verName = jsonStr(body, "versionName", String.valueOf(vc));
                if (vc > VERSION_CODE && !urlApk.isEmpty()) {
                    handler.post(() -> new AlertDialog.Builder(MainActivity.this)
                            .setTitle("Обновление " + verName)
                            .setMessage("Доступна новая версия приложения (" + VERSION_NAME + " → " + verName + ").\n\n"
                                    + (notes.isEmpty() ? "" : notes + "\n\n")
                                    + "APK откроется в браузере для скачивания и установки.")
                            .setPositiveButton("Обновить", (d, w) -> {
                                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(urlApk)));
                            })
                            .setNegativeButton("Позже", null)
                            .show());
                }
            } catch (Throwable ignored) {
            }
        }, "ota-check").start();
    }

    private static int jsonInt(String body, String key, int def) {
        String v = jsonStr(body, key, null);
        if (v == null) return def;
        try { return Integer.parseInt(v.replaceAll("[^0-9-]", "")); } catch (Exception e) { return def; }
    }

    private static String jsonStr(String body, String key, String def) {
        String pat = "\"" + key + "\"";
        int i = body.indexOf(pat);
        if (i < 0) return def;
        int c = body.indexOf(':', i + pat.length());
        if (c < 0) return def;
        int q1 = body.indexOf('"', c);
        if (q1 < 0) return def;
        int q2 = body.indexOf('"', q1 + 1);
        if (q2 < 0) return def;
        return body.substring(q1 + 1, q2);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
