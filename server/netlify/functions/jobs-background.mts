// Background function (name ends in "-background"): reads uploads, runs OCR and builds activities for up to 15 minutes.
import { backgroundJobs } from "../../dist/netlify.mjs";

export default async () => { await backgroundJobs(); };
