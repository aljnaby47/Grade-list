
package com.grader100.teachergradebook;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidDownloaderPlugin.class);
        super.onCreate(savedInstanceState);

        configureSystemBars();
        configureWebView();
        applySystemBarInsetsToContent();
    }

    private void configureSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        getWindow().setStatusBarColor(Color.parseColor("#1e3a8a"));
        getWindow().setNavigationBarColor(Color.parseColor("#0f172a"));

        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(
                getWindow(), getWindow().getDecorView()
            );

        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
    }

    private void applySystemBarInsetsToContent() {
        View content = findViewById(android.R.id.content);
        if (content == null) return;

        content.setBackgroundColor(Color.parseColor("#1e3a8a"));

        final int left = content.getPaddingLeft();
        final int top = content.getPaddingTop();
        final int right = content.getPaddingRight();
        final int bottom = content.getPaddingBottom();

        ViewCompat.setOnApplyWindowInsetsListener(
            content, (view, windowInsets) -> {

                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                );

                view.setPadding(
                    left + insets.left,
                    top + insets.top,
                    right + insets.right,
                    bottom + insets.bottom
                );

                return WindowInsetsCompat.CONSUMED;
            }
        );

        ViewCompat.requestApplyInsets(content);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        if (getBridge() == null) return;

        WebView webView = getBridge().getWebView();
        if (webView == null) return;

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setTextZoom(100);
    }
}
