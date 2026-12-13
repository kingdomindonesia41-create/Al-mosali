package com.alfarouq.mawaqit;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class AdhanAlarmReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    Intent service = new Intent(context, AdhanPlaybackService.class);
    service.putExtra("label", intent.getStringExtra("label"));
    if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service); else context.startService(service);
  }
}
