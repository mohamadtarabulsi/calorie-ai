import { ExpoRoot } from 'expo-router';

export default function App() {
  const context = (require as any).context('./app');
  return <ExpoRoot context={context} />;
}
