package br.com.studiohelmer.agenda;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
