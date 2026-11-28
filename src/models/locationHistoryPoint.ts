export interface LocationHistoryPoint {
  id: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  batteryLevel: number | null;
  areaLabel: string;
  wasEmergency: boolean;
  recordedAt: string; // ISO string
}
