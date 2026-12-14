// The app's entry: Expo Router's, then live tracking's background task (§10). When Android wakes the
// app in the background to carry the driver's spot, no screen is drawn and the root layout never
// loads, so the task is defined here, as the app's code loads.
import 'expo-router/entry';
import './src/features/driver/tracking';
