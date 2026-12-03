package com.dogenvcheck.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AmbientLightPlugin.class); // 조도 센서 (super.onCreate 전에 등록해야 함)
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
