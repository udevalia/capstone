export const config = {
  port: Number(process.env.PORT ?? 3000),
  videoEngineUrl: process.env.VIDEO_ENGINE_URL ?? 'http://localhost:8000',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 104857600),
};
