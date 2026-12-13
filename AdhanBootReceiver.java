package com.alfarouq.mawaqit;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

public class AdhanBootReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) {
    if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
    try {
      String raw=context.getSharedPreferences("farouq_adhan",Context.MODE_PRIVATE).getString("alarms_json","[]");
      JSONArray alarms=new JSONArray(raw); AlarmManager manager=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
      boolean exact=Build.VERSION.SDK_INT<31 || manager.canScheduleExactAlarms();
      for(int i=0;i<alarms.length();i++){
        JSONObject a=alarms.getJSONObject(i); int id=a.getInt("id"); long at=a.getLong("at");
        if(at<=System.currentTimeMillis()) continue;
        Intent alarm=new Intent(context,AdhanAlarmReceiver.class); alarm.putExtra("id",id); alarm.putExtra("label",a.optString("label","الصلاة"));
        PendingIntent pi=PendingIntent.getBroadcast(context,id,alarm,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        if(Build.VERSION.SDK_INT>=23){ if(exact) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi); else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi); } else manager.setExact(AlarmManager.RTC_WAKEUP,at,pi);
      }
    } catch(Exception ignored) {}
  }
}
