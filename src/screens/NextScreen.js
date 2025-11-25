import React from 'react';
import { SafeAreaView, StyleSheet, View } from 'react-native';
import { WHITE } from '../theme/colors';

export default function NextScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.blankArea} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: WHITE,
  },
  blankArea: {
    flex: 1,
  },
});
