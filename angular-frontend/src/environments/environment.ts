// Populate these public Firebase web client values from root firebase-applet-config.json
export const environment = {
  production: false,
  apiBaseUrl: '', // Empty uses Angular proxy.conf.json in dev and same-origin in production
  firebase: {
    projectId: '',
    appId: '',
    apiKey: '',
    authDomain: '',
    storageBucket: '',
    messagingSenderId: '',
  },
};
