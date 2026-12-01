import { z } from 'zod';

/** EMQX'in HTTP kimlik doğrulama isteği (docker/emqx/entrypoint.sh gövdesi). */
export const mqttAuthSchema = z.object({
  username: z.string().max(256),
  password: z.string().max(1024),
  clientid: z.string().max(256)
});
