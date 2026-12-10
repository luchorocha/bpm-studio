package com.bpmstudio.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Enable edge-to-edge before super.onCreate so Capacitor's SystemBars plugin
        // configures WindowInsets and light/dark bar appearance on top of it.
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
