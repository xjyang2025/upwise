// Every /api request. The app itself lives in server/src (the same code the Docker/Render server runs).
import { apiHandler } from "../../dist/netlify.mjs";

export default apiHandler;

export const config = { path: "/api/*" };
