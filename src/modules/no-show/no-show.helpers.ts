import { Trip } from '@modules/core/entities/trip.entity';

export function flattenPerson(p: any) {
  if (!p) return p;
  const u = p.user ?? {};
  return {
    ...p,
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    phone: u.phone,
    profileImage: u.profileImage,
  };
}

export function pageMeta(page: number, limit: number, total: number) {
  return { page, limit, total, pageCount: Math.max(1, Math.ceil(total / limit)) };
}

export function pickupCoords(trip: Trip): { lat: number; lng: number } | null {
  const raw: any = trip.departureLatlong;
  if (!Array.isArray(raw) || !raw.length) return null;
  let lat: any, lng: any;
  if (typeof raw[0] === 'number') [lat, lng] = raw;
  else {
    const o = raw[0] ?? {};
    lat = o.lat ?? o.latitude;
    lng = o.lng ?? o.lon ?? o.longitude;
  }
  lat = Number(lat); lng = Number(lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export function computeWindow(trip: Trip, minWaitMinutes: number, windowHours: number) {
  const t = trip.departureTime.length === 5 ? `${trip.departureTime}:00` : trip.departureTime;
  const departure = new Date(`${trip.departureDate}T${t}+01:00`); // Lagos, no DST
  return {
    opensAt: new Date(departure.getTime() + minWaitMinutes * 60_000),
    closesAt: new Date(departure.getTime() + windowHours * 3_600_000),
  };
}