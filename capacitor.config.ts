import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kineticlog.app',
  appName: 'Kinetic Log',
  webDir: 'dist',
  android: {
    backgroundColor: '#09090b',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#10b981',
      sound: 'default',
    },
  },
};

export default config;
