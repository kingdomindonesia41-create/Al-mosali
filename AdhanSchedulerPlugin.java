package com.alfarouq.mawaqit;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(name = "AdhanScheduler")
public class AdhanSchedulerPlugin extends Plugin {
  private static final String PREFS = "farouq_adhan";

  @PluginMethod
  public void saveAudio(PluginCall call) {
    String data = call.getString("base64");
    if (data == null || data.isEmpty()) { call.reject("ملف الصوت فارغ"); return; }
    try {
      byte[] bytes = Base64.decode(data, Base64.DEFAULT);
      if (bytes.length > 12 * 1024 * 1024) { call.reject("حجم ملف الأذان يجب ألا يتجاوز 12 ميغابايت"); return; }
      File file = new File(getContext().getFilesDir(), "farouq-adhan-audio");
      try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); out.flush(); }
      getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("audio_path", file.getAbsolutePath()).apply();
      JSObject result = new JSObject(); result.put("saved", true); result.put("bytes", bytes.length); call.resolve(result);
    } catch (Exception e) { call.reject("تعذر حفظ ملف الأذان", e); }
  }

  @PluginMethod
  public void schedule(PluginCall call) {
    try {
      JSONArray alarms = call.getArray("alarms");
      if (alarms == null) { call.reject("قائمة التنبيهات غير موجودة"); return; }
      AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
      boolean exact = Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms();
      cancelIds(manager);
      JSONArray stored = new JSONArray();
      int scheduled = 0;
      for (int i=0; i<alarms.length(); i++) {
        JSONObject item = alarms.getJSONObject(i);
        int id = item.getInt("id"); long at = item.getLong("at"); String label = item.optString("label", "الصلاة");
        if (at <= System.currentTimeMillis()) continue;
        Intent intent = new Intent(getContext(), AdhanAlarmReceiver.class);
        intent.putExtra("label", label); intent.putExtra("id", id);
        PendingIntent pi = PendingIntent.getBroadcast(getContext(), id, intent, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        if (Build.VERSION.SDK_INT >= 23) { if (exact) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); }
        else manager.setExact(AlarmManager.RTC_WAKEUP, at, pi);
        stored.put(id); scheduled++;
      }
      getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("alarm_ids", stored.toString()).putString("alarms_json", alarms.toString()).apply();
      JSObject result = new JSObject(); result.put("scheduled", scheduled); result.put("exact", exact); call.resolve(result);
    } catch (Exception e) { call.reject("تعذر جدولة الأذان", e); }
  }

  private void cancelIds(AlarmManager manager) {
    try {
      JSONArray ids = new JSONArray(getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("alarm_ids", "[]"));
      for (int i=0;i<ids.length();i++) {
        int id=ids.getInt(i); Intent intent=new Intent(getContext(), AdhanAlarmReceiver.class);
        PendingIntent pi=PendingIntent.getBroadcast(getContext(), id, intent, PendingIntent.FLAG_NO_CREATE | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        if(pi!=null){ manager.cancel(pi); pi.cancel(); }
      }
    } catch(Exception ignored) {}
  }

  @PluginMethod
  public void cancel(PluginCall call) {
    try { cancelIds((AlarmManager)getContext().getSystemService(Context.ALARM_SERVICE)); call.resolve(); }
    catch(Exception e){ call.reject("تعذر إلغاء التنبيهات",e); }
  }

  @PluginMethod
  public void test(PluginCall call) {
    try {
      String path = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("audio_path", null);
      if (path == null || !new File(path).exists()) { call.reject("احفظ ملف الأذان أولًا"); return; }
      Intent service = new Intent(getContext(), AdhanPlaybackService.class); service.putExtra("label", "اختبار الصوت");
      if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(service); else getContext().startService(service);
      call.resolve();
    } catch (Exception e) { call.reject("تعذر تشغيل الاختبار", e); }
  }

  @PluginMethod
  public void exactAlarmPermission(PluginCall call) {
    boolean allowed = Build.VERSION.SDK_INT < 31 || ((AlarmManager)getContext().getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms();
    if (!allowed && Build.VERSION.SDK_INT >= 31) {
      try { getContext().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:"+getContext().getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch(Exception ignored) {}
    }
    try { JSObject r=new JSObject(); r.put("allowed",allowed); call.resolve(r); } catch(Exception e){ call.resolve(); }
  }
}
