package com.bpmstudio.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Apply the no-action-bar theme before touching the window. EdgeToEdge.enable()
        // accesses the decor view, which creates it immediately; the launch theme
        // (Theme.SplashScreen) inherits a platform ActionBar on API 29+, so without this
        // a native title bar would be attached before BridgeActivity switches the theme.
        setTheme(R.style.AppTheme_NoActionBar);
        // Enable edge-to-edge before super.onCreate so Capacitor's SystemBars plugin
        // configures WindowInsets and light/dark bar appearance on top of it.
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
