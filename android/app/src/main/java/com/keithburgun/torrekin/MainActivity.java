package com.keithburgun.torrekin;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // in-app updates (ApkUpdaterPlugin.java)
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        // let the title music start without a tap
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        }
    }
}
