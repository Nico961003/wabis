import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "mx.wabis.catalogo",
  appName: "Wabis",
  webDir: "dist",
  android: { allowMixedContent: false },
  plugins: {
    CapacitorHttp: { enabled: true },
    CapacitorSQLite: { androidIsEncryption: false },
    SplashScreen: { launchShowDuration: 800, backgroundColor: "#fff5f8" },
  },
};

export default config;
