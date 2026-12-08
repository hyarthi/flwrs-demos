package io.flwrs.kiosk;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.http.SslError;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Shows one web page full screen and keeps it there: no system bars, the
 * screen kept on, Back ignored, and the page loaded again every few seconds
 * while it can't be reached (e.g. while the machine serving it boots).
 *
 * Its cache is cleared when it starts and when the URL is set, so it shows
 * the page's current files. The URL is set once and remembered:
 *   adb shell am start -n io.flwrs.kiosk/.KioskActivity -e url http://host:port/
 * Without one it shows a black screen and says so in the log (tag FlwrsKiosk).
 *
 * It can also keep a program running beside the page (see Helper), set and
 * remembered the same way: -e helper '<shell command>' ('' stops it).
 */
public final class KioskActivity extends Activity {
    static final String TAG = "FlwrsKiosk";
    private static final String PREFS = "kiosk";
    private static final String KEY_URL = "url";
    private static final String KEY_HELPER = "helper";
    private static final long RETRY_MS = 5_000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private WebView web;
    private String url;
    private boolean failed;

    private final Runnable retry = new Runnable() {
        @Override public void run() {
            if (url != null) {
                Log.i(TAG, "loading " + url);
                failed = false;
                web.loadUrl(url);
            }
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        WebView.setWebContentsDebuggingEnabled(true);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i(TAG, "console: " + m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return false; // links stay in the kiosk
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) fail("error " + err.getErrorCode() + ": " + err.getDescription());
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse res) {
                if (req.isForMainFrame()) fail("HTTP " + res.getStatusCode());
            }
            @Override public void onReceivedSslError(WebView view, SslErrorHandler h, SslError err) {
                h.cancel();
                fail("TLS error " + err.getPrimaryError());
            }
            @Override public void onPageFinished(WebView view, String loaded) {
                if (!failed) Log.i(TAG, "loaded " + loaded);
            }
        });
        setContentView(web);

        // Always the page as it is now: a demo's files change between shows,
        // and the WebView would otherwise go on with its cached copies.
        web.clearCache(true);
        url = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_URL, null);
        takeUrl(getIntent());
        retry.run();
        Helper.set(getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_HELPER, null));
        takeHelper(getIntent());
        if (url == null) Log.w(TAG, "no URL set: am start -n io.flwrs.kiosk/.KioskActivity -e url <url>");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        takeHelper(intent);
        if (takeUrl(intent)) {
            web.clearCache(true);
            handler.removeCallbacks(retry);
            retry.run();
        }
    }

    /** Takes a new URL from the intent's `url` extra, if any, and remembers it. */
    private boolean takeUrl(Intent intent) {
        String given = intent == null ? null : intent.getStringExtra(KEY_URL);
        if (given == null || given.isEmpty()) return false;
        url = given;
        SharedPreferences.Editor e = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
        e.putString(KEY_URL, url);
        e.commit();
        Log.i(TAG, "URL set to " + url);
        return true;
    }

    /** Takes a helper command from the intent's `helper` extra, if any ('' = none), and remembers it. */
    private void takeHelper(Intent intent) {
        if (intent == null || !intent.hasExtra(KEY_HELPER)) return;
        String given = intent.getStringExtra(KEY_HELPER);
        if (given == null) given = "";
        SharedPreferences.Editor e = getSharedPreferences(PREFS, MODE_PRIVATE).edit();
        e.putString(KEY_HELPER, given);
        e.commit();
        Log.i(TAG, given.isEmpty() ? "helper removed" : "helper set to " + given);
        Helper.set(given);
    }

    private void fail(String why) {
        failed = true;
        Log.w(TAG, url + ": " + why + "; again in " + RETRY_MS / 1000 + " s");
        // A dark screen that says what it waits for, so it doesn't look frozen.
        String html = "<html><body style='margin:0;background:#000;color:#555;font:16px sans-serif;"
                + "display:flex;align-items:flex-end;justify-content:center;height:100vh'>"
                + "<p style='margin:24px'>Waiting for " + escape(url) + " (" + escape(why) + ")</p></body></html>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, RETRY_MS);
    }

    private static String escape(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideBars();
        web.onResume();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) hideBars();
    }

    private void hideBars() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public boolean onKeyDown(int code, KeyEvent event) {
        if (code == KeyEvent.KEYCODE_BACK) return true; // stay on the page
        return super.onKeyDown(code, event);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(retry);
        web.destroy();
        super.onDestroy();
    }
}
