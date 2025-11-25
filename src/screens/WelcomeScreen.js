import React from 'react';
import { SafeAreaView, View, Text, Pressable, StatusBar, StyleSheet } from 'react-native';
import { UCLA_BLUE, GOLD, WHITE } from '../theme/colors';

export default function WelcomeScreen({ navigation }) {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.content}>
        <Text style={styles.title}>Welcome</Text>
        <Text style={styles.subtitle}>Thanks for testing the hand following app.</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={() => navigation.navigate('Next')}
      >
        <Text style={styles.buttonText}>Continue</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UCLA_BLUE,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 36,
    fontWeight: '700',
    color: WHITE,
    letterSpacing: 0.5,
  },
  subtitle: {
    marginTop: 12,
    fontSize: 16,
    color: WHITE,
    textAlign: 'center',
    lineHeight: 22,
  },
  button: {
    margin: 24,
    backgroundColor: GOLD,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.9,
  },
  buttonText: {
    fontSize: 18,
    fontWeight: '600',
    color: UCLA_BLUE,
    letterSpacing: 0.5,
  },
});
