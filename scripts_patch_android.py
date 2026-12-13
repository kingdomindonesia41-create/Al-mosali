from pathlib import Path
import shutil, xml.etree.ElementTree as ET
root=Path(__file__).parent
android=root/'android'
if not (android/'app/src/main/AndroidManifest.xml').exists(): raise SystemExit('Android project not generated')
src=root/'android-template/app/src/main'
dst=android/'app/src/main'
for rel in ['java/com/alfarouq/mawaqit/MainActivity.java','java/com/alfarouq/mawaqit/AdhanSchedulerPlugin.java','java/com/alfarouq/mawaqit/AdhanAlarmReceiver.java','java/com/alfarouq/mawaqit/AdhanPlaybackService.java','java/com/alfarouq/mawaqit/AdhanStopReceiver.java','java/com/alfarouq/mawaqit/AdhanBootReceiver.java']:
    target=dst/rel; target.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(src/rel,target)
manifest=android/'app/src/main/AndroidManifest.xml'
tree=ET.parse(manifest); r=tree.getroot(); ns='http://schemas.android.com/apk/res/android'; ET.register_namespace('android',ns)
perms=['android.permission.RECEIVE_BOOT_COMPLETED','android.permission.POST_NOTIFICATIONS','android.permission.FOREGROUND_SERVICE','android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK','android.permission.SCHEDULE_EXACT_ALARM','android.permission.WAKE_LOCK']
for perm in perms:
    if not any(x.attrib.get('{%s}name'%ns)==perm for x in r.findall('uses-permission')):
        ET.SubElement(r,'uses-permission',{'{%s}name'%ns:perm})
app=r.find('application')
components=[
 ('service','com.alfarouq.mawaqit.AdhanPlaybackService',{'{%s}exported'%ns:'false','{%s}foregroundServiceType'%ns:'mediaPlayback'}),
 ('receiver','com.alfarouq.mawaqit.AdhanAlarmReceiver',{'{%s}enabled'%ns:'true','{%s}exported'%ns:'false'}),
 ('receiver','com.alfarouq.mawaqit.AdhanStopReceiver',{'{%s}enabled'%ns:'true','{%s}exported'%ns:'false'}),
 ('receiver','com.alfarouq.mawaqit.AdhanBootReceiver',{'{%s}enabled'%ns:'true','{%s}exported'%ns:'true'}),
]
for tag,name,attrs in components:
    if not any(x.attrib.get('{%s}name'%ns)==name for x in app.findall(tag)):
        ET.SubElement(app,tag,{'{%s}name'%ns:name,**attrs})
boot=next(x for x in app.findall('receiver') if x.attrib.get('{%s}name'%ns)=='com.alfarouq.mawaqit.AdhanBootReceiver')
if boot.find('intent-filter') is None:
    flt=ET.SubElement(boot,'intent-filter')
    for action in ['android.intent.action.BOOT_COMPLETED','android.intent.action.MY_PACKAGE_REPLACED']:
        ET.SubElement(flt,'action',{'{%s}name'%ns:action})
tree.write(manifest,encoding='utf-8',xml_declaration=True)
print('Patched Android manifest and native adhan service.')
