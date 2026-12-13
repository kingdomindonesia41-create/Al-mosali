package com.alfarouq.mawaqit;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import java.io.File;

public class AdhanPlaybackService extends Service {
  private static final String CHANNEL = "farouq_adhan_playback";
  private MediaPlayer player;

  @Override public void onCreate() { super.onCreate(); createChannel(); }

  private void createChannel() {
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel channel = new NotificationChannel(CHANNEL, "أذان مواقيت الفاروق", NotificationManager.IMPORTANCE_HIGH);
      channel.setDescription("تشغيل الأذان عند دخول وقت الصلاة"); channel.setSound(null, null);
      ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(channel);
    }
  }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    String label = intent == null ? "الصلاة" : intent.getStringExtra("label");
    Intent stop = new Intent(this, AdhanStopReceiver.class);
    PendingIntent stopPi = PendingIntent.getBroadcast(this, 9901, stop, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    String channel = Build.VERSION.SDK_INT >= 26 ? CHANNEL : "";
    Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, channel) : new Notification.Builder(this);
    builder.setSmallIcon(getApplicationInfo().icon).setContentTitle("حان وقت صلاة " + (label == null ? "الصلاة" : label))
      .setContentText("مواقيت الفاروق • جارٍ تشغيل الأذان")
      .setOngoing(true).setCategory(Notification.CATEGORY_ALARM)
      .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, "إيقاف الأذان", stopPi).build());
    Notification notification = builder.build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(9901, notification, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    else startForeground(9901, notification);
    playSavedAudio();
    return START_NOT_STICKY;
  }

  private void playSavedAudio() {
    try {
      String path = getSharedPreferences("farouq_adhan", MODE_PRIVATE).getString("audio_path", null);
      if (path == null || !new File(path).exists()) { stopSelf(); return; }
      if (player != null) { player.release(); player = null; }
      player = new MediaPlayer();
      player.setWakeMode(getApplicationContext(), android.os.PowerManager.PARTIAL_WAKE_LOCK);
      player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
      player.setDataSource(path); player.setOnCompletionListener(mp -> stopSelf()); player.setOnErrorListener((mp, what, extra) -> { stopSelf(); return true; });
      player.prepare(); player.start();
    } catch (Exception e) { stopSelf(); }
  }

  @Override public void onDestroy() { if (player != null) { try { if(player.isPlaying()) player.stop(); player.release(); } catch(Exception ignored){} player=null; } stopForeground(true); super.onDestroy(); }
  @Override public IBinder onBind(Intent intent) { return null; }
}
