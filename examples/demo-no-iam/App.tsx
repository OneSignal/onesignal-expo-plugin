import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { OneSignal } from 'react-native-onesignal';

const DEFAULT_APP_ID = '1154c350-e715-4b71-a58b-1b84b6745baa';
const ONESIGNAL_APP_ID = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID?.trim() || DEFAULT_APP_ID;
const TEST_IMAGE_URL = 'https://media.onesignal.com/automated_push_templates/ratings_template.png';
const ANDROID_STATUS_BAR_HEIGHT = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0;

export default function App() {
  const [hasNotificationPermission, setHasNotificationPermission] = useState<boolean | null>(null);
  const [pushSubscriptionId, setPushSubscriptionId] = useState<string | null>(null);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [sendingNotification, setSendingNotification] = useState<'image' | 'text' | null>(null);

  const refreshPushState = useCallback(() => {
    void OneSignal.Notifications.getPermissionAsync()
      .then(setHasNotificationPermission)
      .catch(() => {
        setHasNotificationPermission(null);
      });

    void OneSignal.User.pushSubscription
      .getIdAsync()
      .then(setPushSubscriptionId)
      .catch(() => {
        setPushSubscriptionId(null);
      });
  }, []);

  useEffect(() => {
    const handlePushSubscriptionChange = (event: { current: { id?: string } }) => {
      setPushSubscriptionId(event.current.id ?? null);
    };

    OneSignal.initialize(ONESIGNAL_APP_ID);
    if (Platform.OS === 'ios') {
      OneSignal.LiveActivities.setupDefault({
        enablePushToStart: true,
        enablePushToUpdate: true,
      });
    }
    OneSignal.User.pushSubscription.addEventListener('change', handlePushSubscriptionChange);
    refreshPushState();

    return () => {
      OneSignal.User.pushSubscription.removeEventListener('change', handlePushSubscriptionChange);
    };
  }, [refreshPushState]);

  const requestNotificationPermission = useCallback(async () => {
    setRequestingPermission(true);
    try {
      const granted = await OneSignal.Notifications.requestPermission(false);
      setHasNotificationPermission(granted);
      refreshPushState();
    } catch (error) {
      Alert.alert('Permission Request Failed', String(error));
    } finally {
      setRequestingPermission(false);
    }
  }, [refreshPushState]);

  // An excluded module ignores setPaused(false) and reports paused, so getPaused() tells
  // the two builds apart. addTrigger can't: it returns quietly either way.
  const checkInAppMessagesModule = useCallback(async () => {
    try {
      OneSignal.InAppMessages.setPaused(false);
      const paused = await OneSignal.InAppMessages.getPaused();
      Alert.alert(
        `getPaused() returned ${paused}`,
        paused
          ? 'The in-app messages module is excluded. The SDK also logs that the module is missing.'
          : 'The in-app messages module is still linked.',
      );
    } catch (error) {
      Alert.alert('In-App Messages Check Failed', String(error));
    }
  }, []);

  const sendNotification = useCallback(
    async (
      payload: {
        headings: { en: string };
        contents: { en: string };
        big_picture?: string;
        ios_attachments?: Record<string, string>;
      },
      type: 'image' | 'text',
    ) => {
      if (!hasNotificationPermission) {
        Alert.alert(
          'Notifications Disabled',
          'Request notification permission before sending a test push.',
        );
        return;
      }

      if (!pushSubscriptionId) {
        Alert.alert('No Push Subscription', 'Allow notifications, then wait for a push ID.');
        return;
      }

      setSendingNotification(type);
      try {
        const response = await fetch('https://onesignal.com/api/v1/notifications', {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.onesignal.v1+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            app_id: ONESIGNAL_APP_ID,
            include_subscription_ids: [pushSubscriptionId],
            ...payload,
          }),
        });

        if (!response.ok) {
          Alert.alert('Send Failed', await response.text());
        }
      } catch (error) {
        Alert.alert('Send Failed', String(error));
      } finally {
        setSendingNotification(null);
      }
    },
    [hasNotificationPermission, pushSubscriptionId],
  );

  const sendTestNotification = useCallback(async () => {
    await sendNotification(
      {
        headings: { en: 'OneSignal No-IAM Demo' },
        contents: { en: 'This test push was sent without linking the in-app messages module.' },
      },
      'text',
    );
  }, [sendNotification]);

  const sendImageNotification = useCallback(async () => {
    await sendNotification(
      {
        headings: { en: 'OneSignal Image Demo' },
        contents: { en: 'This image push was sent without linking the in-app messages module.' },
        big_picture: TEST_IMAGE_URL,
        ios_attachments: {
          demo_image: TEST_IMAGE_URL,
        },
      },
      'image',
    );
  }, [sendNotification]);

  const testLiveActivity = useCallback(() => {
    try {
      OneSignal.LiveActivities.startDefault(
        'demo-no-iam-activity',
        { orderNumber: 'ORD-1234' },
        {
          status: 'preparing',
          message: 'Preparing your no-IAM demo order',
          progress: 0.25,
        },
      );
    } catch (error) {
      Alert.alert('Live Activity Failed', String(error));
    }
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar backgroundColor="#E54B4D" barStyle="light-content" />
      <SafeAreaView style={styles.headerSafeArea}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>OneSignal</Text>
          <Text style={styles.headerSubtitle}>Expo No-IAM Demo</Text>
        </View>
      </SafeAreaView>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.label}>App ID</Text>
              <Text style={styles.value} numberOfLines={1} ellipsizeMode="middle">
                {ONESIGNAL_APP_ID}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Push</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.label}>Permission</Text>
              <Text style={styles.value}>
                {hasNotificationPermission == null
                  ? 'Unknown'
                  : hasNotificationPermission
                    ? 'Granted'
                    : 'Not granted'}
              </Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.label}>Push ID</Text>
              <Text style={styles.value} numberOfLines={1} ellipsizeMode="middle">
                {pushSubscriptionId ?? '-'}
              </Text>
            </View>
            <View style={styles.divider} />
            <TouchableOpacity
              style={[styles.button, requestingPermission && styles.buttonDisabled]}
              onPress={requestNotificationPermission}
              disabled={requestingPermission}
              activeOpacity={0.8}
            >
              {requestingPermission ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>REQUEST PERMISSION</Text>
              )}
            </TouchableOpacity>
            <View style={styles.buttonSpacer} />
            <TouchableOpacity
              style={[styles.button, sendingNotification != null && styles.buttonDisabled]}
              onPress={sendTestNotification}
              disabled={sendingNotification != null}
              activeOpacity={0.8}
            >
              {sendingNotification === 'text' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>SEND TEST NOTIFICATION</Text>
              )}
            </TouchableOpacity>
            <View style={styles.buttonSpacer} />
            <TouchableOpacity
              style={[styles.button, sendingNotification != null && styles.buttonDisabled]}
              onPress={sendImageNotification}
              disabled={sendingNotification != null}
              activeOpacity={0.8}
            >
              {sendingNotification === 'image' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>SEND IMAGE NOTIFICATION</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {Platform.OS === 'ios' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Live Activity</Text>
            <View style={styles.card}>
              <Text style={styles.body}>
                Starts a default OneSignal Live Activity with sample order data.
              </Text>
              <View style={styles.moduleButtonWrap}>
                <TouchableOpacity
                  style={styles.button}
                  onPress={testLiveActivity}
                  activeOpacity={0.8}
                >
                  <Text style={styles.buttonText}>TEST LIVE ACTIVITY</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>In-App Messages Module</Text>
          <View style={styles.card}>
            <Text style={styles.body}>
              Native build configuration excludes the OneSignal in-app messages module. The check
              calls setPaused(false), then getPaused(): true means the module is excluded, false
              means it is still linked.
            </Text>
            <View style={styles.moduleButtonWrap}>
              <TouchableOpacity
                style={styles.outlinedButton}
                onPress={checkInAppMessagesModule}
                activeOpacity={0.8}
              >
                <Text style={styles.outlinedButtonText}>CHECK IN-APP MESSAGES MODULE</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  headerSafeArea: {
    backgroundColor: '#E54B4D',
    paddingTop: ANDROID_STATUS_BAR_HEIGHT,
  },
  scroll: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  header: {
    backgroundColor: '#E54B4D',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#FFFFFF',
    fontSize: 14,
    marginTop: 2,
  },
  content: {
    paddingVertical: 16,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 24,
  },
  sectionTitle: {
    color: '#616161',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingHorizontal: 4,
    textTransform: 'uppercase',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 12,
    borderWidth: 2,
    padding: 12,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    color: '#757575',
    fontSize: 14,
    minWidth: 60,
  },
  value: {
    color: '#616161',
    flex: 1,
    fontFamily: 'monospace',
    fontSize: 12,
    marginLeft: 8,
    textAlign: 'right',
  },
  divider: {
    backgroundColor: '#E8EAED',
    height: 1,
    marginVertical: 8,
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#E54B4D',
    borderRadius: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonSpacer: {
    height: 8,
  },
  moduleButtonWrap: {
    marginTop: 12,
  },
  outlinedButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: '#E54B4D',
    borderRadius: 8,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  outlinedButtonText: {
    color: '#E54B4D',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  body: {
    color: '#616161',
    fontSize: 16,
  },
});
