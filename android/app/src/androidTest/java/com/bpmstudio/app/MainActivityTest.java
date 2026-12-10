package com.bpmstudio.app;

import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class MainActivityTest {

    /**
     * Regression test for the native title bar that appeared once edge-to-edge was enabled.
     * Working with the decor view before BridgeActivity switches to the no-action-bar theme
     * used to attach the launch theme's platform ActionBar on top of the web header.
     */
    @Test
    public void windowHasNoNativeActionBar() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                int actionBarContainerId = activity
                    .getResources()
                    .getIdentifier("action_bar_container", "id", "android");
                assertNotEquals("Platform action bar container id must resolve", 0, actionBarContainerId);
                assertNull(
                    "Native ActionBar/title bar must not be attached to the window",
                    activity.findViewById(actionBarContainerId)
                );
            });
        }
    }
}
