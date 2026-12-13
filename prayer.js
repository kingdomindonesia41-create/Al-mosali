import { PrayerTimes, Coordinates, CalculationMethod, Madhab, Qibla } from "adhan";

const methods = {
  mwl: CalculationMethod.MuslimWorldLeague(),
  makkah: CalculationMethod.UmmAlQura(),
  egypt: CalculationMethod.Egyptian(),
  karachi: CalculationMethod.Karachi(),
  northAmerica: CalculationMethod.NorthAmerica(),
  turkey: CalculationMethod.Turkey()
};

export function prayerTimes(lat, lng, date, method = "mwl", madhab = "shafi") {
  const params = methods[method] || methods.mwl;
  params.madhab = madhab === "hanafi" ? Madhab.Hanafi : Madhab.Shafi;
  const result = new PrayerTimes(new Coordinates(lat, lng), date, params);
  return {
    fajr: result.fajr, sunrise: result.sunrise, dhuhr: result.dhuhr,
    asr: result.asr, maghrib: result.maghrib, isha: result.isha
  };
}
export function qibla(lat,lng) { return Qibla(new Coordinates(lat,lng)); }
export function time(date) {
  return new Intl.DateTimeFormat("ar-MA",{hour:"2-digit",minute:"2-digit",hour12:false}).format(date);
}
export function getNextPrayer(times, now = new Date()) {
  const entries = [
    ["fajr","الفجر"],["dhuhr","الظهر"],["asr","العصر"],["maghrib","المغرب"],["isha","العشاء"]
  ];
  for (const [key,label] of entries) if (times[key] > now) return {key,label,date:times[key]};
  return {key:"fajr",label:"الفجر",date:new Date(times.fajr.getTime()+86400000)};
}
