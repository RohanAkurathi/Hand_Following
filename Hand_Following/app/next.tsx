import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  View,
  Text,
  Pressable,
  FlatList,
  Dimensions,
  LayoutChangeEvent,
} from 'react-native';
import { Camera, useCameraDevice, useCameraPermission, useFrameProcessor } from 'react-native-vision-camera';
import { runOnJS } from 'react-native-reanimated';
import { Asset } from 'expo-asset';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

declare global {
  // Used by frame processor bridge if you expose detectForVideo into the worklet realm.
  // Keeping it typed as any to avoid TS index signature errors.
  // eslint-disable-next-line no-var
  var HandLandmarker: any;
}

type ShapeId = 'box' | 'figure8' | 'triangle';
type Shape = { id: ShapeId; label: string; path: Array<{ x: number; y: number }> };
type Landmark = { x: number; y: number; z?: number };

const UCLA_BLUE = '#2774AE';
const GOLD = '#FFD100';
const WHITE = '#FFFFFF';
const SLATE = '#1F2937';
const LIGHT_GREY = '#E5E7EB';
const overlayPadding = 18;

const SHAPES: Shape[] = [
  { id: 'box', label: 'Box', path: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }, { x: 0.2, y: 0.2 }] },
  { id: 'figure8', label: 'Figure 8', path: [{ x: 0.5, y: 0.2 }, { x: 0.75, y: 0.35 }, { x: 0.5, y: 0.5 }, { x: 0.25, y: 0.65 }, { x: 0.5, y: 0.8 }, { x: 0.75, y: 0.65 }, { x: 0.5, y: 0.5 }, { x: 0.25, y: 0.35 }, { x: 0.5, y: 0.2 }] },
  { id: 'triangle', label: 'Triangle', path: [{ x: 0.5, y: 0.15 }, { x: 0.8, y: 0.75 }, { x: 0.2, y: 0.75 }, { x: 0.5, y: 0.15 }] },
];

export default function NextScreen() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('front');
  const [activeShapeId, setActiveShapeId] = useState<ShapeId>('box');
  const [isTracking, setIsTracking] = useState(false);
  const [meanError, setMeanError] = useState<number | null>(null);
  const [latestDeviation, setLatestDeviation] = useState<number | null>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const [landmarkerReady, setLandmarkerReady] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('Loading hand model…');
  const landmarkerRef = useRef<HandLandmarker | null>(null);

  const activeShape = useMemo(
    () => SHAPES.find((shape) => shape.id === activeShapeId) ?? SHAPES[0],
    [activeShapeId],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const asset = Asset.fromModule(require('../assets/models/hand_landmarker.task'));
        await asset.downloadAsync();
        const baseOptionsPath = asset.localUri ?? asset.uri;
        const resolver = await FilesetResolver.forVisionTasks();
        const lm = await HandLandmarker.createFromOptions(resolver, {
          baseOptions: { modelAssetPath: baseOptionsPath },
          // Using string literal to avoid VisionRunningMode type mismatch in some SDK versions.
          runningMode: 'VIDEO' as const,
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        if (!cancelled) {
          landmarkerRef.current = lm;
          setLandmarkerReady(true);
          setLoadingMessage('');
        }
      } catch (err) {
        console.warn('Failed to load hand landmarker', err);
        if (!cancelled) setLoadingMessage('Could not load hand model');
      }
    })();
    return () => {
      cancelled = true;
      landmarkerRef.current?.close();
    };
  }, []);

  const handleStart = async () => {
    if (!hasPermission) {
      const granted = await requestPermission();
      if (!granted) return;
    }
    setMeanError(null);
    setLatestDeviation(null);
    setIsTracking(true);
  };

  const handleStop = () => setIsTracking(false);

  const handleLandmarks = (landmarks: Landmark[]) => {
    if (!isTracking || !activeShape) return;
    const fingertip = landmarks?.[8];
    if (!fingertip) return;

    const { width, height } = previewSize.width && previewSize.height ? previewSize : Dimensions.get('window');
    const pathPoints = activeShape.path.map((p) => ({ x: overlayPadding + p.x * (width - overlayPadding * 2), y: overlayPadding + p.y * (height - overlayPadding * 2) }));
    const tip = { x: overlayPadding + fingertip.x * (width - overlayPadding * 2), y: overlayPadding + fingertip.y * (height - overlayPadding * 2) };
    const deviation = distanceToPath(tip, pathPoints);
    setLatestDeviation(deviation);
    setMeanError((prev) => (prev == null ? deviation : (prev + deviation) / 2));
  };

  const frameProcessor = useFrameProcessor((frame) => {
    'worklet';
    // You must expose detectForVideo into the worklet realm; otherwise no-op.
    const lm = globalThis.HandLandmarker?.detectForVideo?.(landmarkerRef.current, frame, Date.now());
    if (lm?.landmarks?.[0]) {
      runOnJS(handleLandmarks)(lm.landmarks[0]);
    }
  }, [isTracking]);

  if (!device) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Camera not found</Text>
        <Text style={styles.permissionText}>No front camera available.</Text>
      </SafeAreaView>
    );
  }

  if (!hasPermission) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>Camera required</Text>
        <Text style={styles.permissionText}>Please allow camera access to capture your tracing.</Text>
        <Pressable style={styles.primaryButton} onPress={requestPermission}>
          <Text style={styles.primaryButtonText}>Grant permission</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Trace the shape</Text>
        <Text style={styles.headerSubtitle}>Place phone ~3 ft away, selfie camera facing you. Keep hand in frame and trace the blue path.</Text>
      </View>

      <View style={styles.shapePicker}>
        <FlatList
          data={SHAPES}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          renderItem={({ item }) => {
            const isActive = item.id === activeShapeId;
            return (
              <Pressable style={[styles.shapeChip, isActive && styles.shapeChipActive]} onPress={() => setActiveShapeId(item.id)}>
                <Text style={[styles.shapeChipText, isActive && styles.shapeChipTextActive]}>{item.label}</Text>
              </Pressable>
            );
          }}
        />
      </View>

      <View
        style={styles.previewContainer}
        onLayout={(event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          setPreviewSize({ width, height });
        }}
      >
        <Camera
          style={styles.camera}
          device={device}
          isActive={isTracking}
          fps={15}
          frameProcessor={landmarkerReady ? frameProcessor : undefined}
        />
        <ShapeOverlay shape={activeShape} size={previewSize} padding={overlayPadding} />
        {!isTracking && (
          <View style={styles.overlayPrompt} pointerEvents="none">
            <Text style={styles.overlayPromptText}>{loadingMessage || 'Hold your hand here and press Start'}</Text>
          </View>
        )}
      </View>

      <View style={styles.metricsRow}>
        <Metric label="Latest deviation" value={latestDeviation} />
        <Metric label="Average deviation" value={meanError} />
      </View>

      <Pressable
        disabled={!landmarkerReady}
        style={({ pressed }) => [
          styles.primaryButton,
          pressed && styles.primaryButtonPressed,
          isTracking && styles.secondaryButton,
          !landmarkerReady && styles.disabledButton,
        ]}
        onPress={isTracking ? handleStop : handleStart}
      >
        <Text style={[styles.primaryButtonText, isTracking && styles.secondaryButtonText]}>
          {isTracking ? 'Stop' : landmarkerReady ? 'Start tracking' : 'Loading model…'}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

function distanceToPath(point: { x: number; y: number }, path: Array<{ x: number; y: number }>): number {
  if (path.length < 2) return 0;
  let minDistance = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    minDistance = Math.min(minDistance, distancePointToSegment(point, a, b));
  }
  return Math.round(minDistance);
}

function distancePointToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(p.x - b.x, p.y - b.y);
  const t = c1 / c2;
  const proj = { x: a.x + t * vx, y: a.y + t * vy };
  return Math.hypot(p.x - proj.x, p.y - proj.y);
}

function Metric({ label, value }: { label: string; value: number | null }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value != null ? `${value} px` : '--'}</Text>
    </View>
  );
}

function ShapeOverlay({ shape, size, padding = 0 }: { shape: Shape; size: { width: number; height: number }; padding?: number }) {
  const width = size.width || Dimensions.get('window').width;
  const height = size.height || Dimensions.get('window').height;
  const innerWidth = Math.max(width - padding * 2, 0);
  const innerHeight = Math.max(height - padding * 2, 0);
  const points = shape.path.map((p) => ({
    x: padding + p.x * innerWidth,
    y: padding + p.y * innerHeight,
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {points.map((point, idx) => {
        const next = points[idx + 1];
        if (!next) return null;
        const lineStyle = lineBetween(point, next);
        return <View key={`${point.x}-${point.y}-${idx}`} style={[styles.shapeLine, lineStyle]} />;
      })}
    </View>
  );
}

function lineBetween(
  a: { x: number; y: number },
  b: { x: number; y: number },
): { left: number; top: number; width: number; height: number; transform: { rotateZ: string }[] } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const thickness = 5;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  return {
    left: cx - length / 2,
    top: cy - thickness / 2,
    width: length,
    height: thickness,
    transform: [{ rotateZ: `${angle}deg` }],
  };
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: WHITE, paddingHorizontal: 18, paddingTop: 14 },
  header: { marginBottom: 16, paddingHorizontal: 4 },
  headerTitle: { fontSize: 28, fontWeight: '800', color: SLATE, letterSpacing: 0.4 },
  headerSubtitle: { marginTop: 8, fontSize: 16, color: '#4B5563', lineHeight: 22 },
  shapePicker: { marginBottom: 16 },
  shapeChip: { backgroundColor: LIGHT_GREY, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 14, marginRight: 12 },
  shapeChipActive: { backgroundColor: UCLA_BLUE },
  shapeChipText: { color: SLATE, fontWeight: '700', fontSize: 15 },
  shapeChipTextActive: { color: WHITE },
  previewContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    aspectRatio: 3 / 4,
    minHeight: 380,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0B1224',
    borderWidth: 1,
    borderColor: '#0F172A',
    marginBottom: 12,
  },
  camera: { flex: 1 },
  shapeLine: { position: 'absolute', backgroundColor: 'rgba(39,116,174,0.95)', borderRadius: 12 },
  overlayPrompt: { position: 'absolute', bottom: 12, left: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.5)', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12 },
  overlayPromptText: { color: WHITE, textAlign: 'center', fontWeight: '700', fontSize: 16 },
  metricsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 12, marginTop: 4 },
  metric: { flex: 1, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: LIGHT_GREY },
  metricLabel: { color: '#4B5563', fontSize: 15 },
  metricValue: { marginTop: 4, fontSize: 20, fontWeight: '700', color: SLATE },
  primaryButton: { backgroundColor: UCLA_BLUE, paddingVertical: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryButtonPressed: { opacity: 0.9 },
  primaryButtonText: { fontSize: 19, fontWeight: '800', color: WHITE, letterSpacing: 0.4 },
  secondaryButton: { backgroundColor: LIGHT_GREY },
  secondaryButtonText: { color: SLATE },
  disabledButton: { backgroundColor: '#9CA3AF' },
  permissionContainer: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: WHITE },
  permissionTitle: { fontSize: 24, fontWeight: '700', color: SLATE },
  permissionText: { marginTop: 8, fontSize: 15, color: '#4B5563', lineHeight: 21 },
});
