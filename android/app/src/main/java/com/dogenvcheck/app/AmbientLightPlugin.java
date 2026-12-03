package com.dogenvcheck.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 폰 앞면의 조도 센서 값을 lux로 실시간 전달한다.
 * JS: registerPlugin('AmbientLight') → isAvailable / start / stop, 이벤트 'lux' { lux }
 */
@CapacitorPlugin(name = "AmbientLight")
public class AmbientLightPlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor lightSensor;
    private boolean running = false;
    private long lastSent = 0;

    @Override
    public void load() {
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        lightSensor = sensorManager != null ? sensorManager.getDefaultSensor(Sensor.TYPE_LIGHT) : null;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", lightSensor != null);
        call.resolve(ret);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (lightSensor == null) {
            call.reject("이 폰에는 조도 센서가 없어요.");
            return;
        }
        if (!running) {
            sensorManager.registerListener(this, lightSensor, SensorManager.SENSOR_DELAY_UI);
            running = true;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopSensor();
        call.resolve();
    }

    private void stopSensor() {
        if (running && sensorManager != null) {
            sensorManager.unregisterListener(this);
            running = false;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        long now = System.currentTimeMillis();
        if (now - lastSent < 200) return; // 초당 5번이면 화면 갱신에 충분
        lastSent = now;
        JSObject data = new JSObject();
        data.put("lux", event.values[0]);
        notifyListeners("lux", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    // 앱이 백그라운드로 가면 센서를 멈춰 배터리를 아낀다
    @Override
    protected void handleOnPause() {
        stopSensor();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        stopSensor();
        super.handleOnDestroy();
    }
}
