package com.alfarouq.mawaqit;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(android.os.Bundle savedInstanceState) {
    registerPlugin(AdhanSchedulerPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
