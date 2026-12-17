import { defineEnv } from "hamur"

export default defineEnv({
  SITE_URL: { public: true, static: true, default: "http://localhost:4321", description: "Public address of the site" },
  PUBLIC_CONTACT_EMAIL: { public: true, static: true, default: "", description: "Address shown on the contact page" },
})
