package com.alfarouq.mawaqit;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
public class AdhanStopReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) { context.stopService(new Intent(context, AdhanPlaybackService.class)); }
}
