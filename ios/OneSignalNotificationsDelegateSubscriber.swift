import ExpoModulesCore
import UIKit
import UserNotifications

/**
 Lets expo-notifications receive notifications in an app that also uses OneSignal.

 The OneSignal iOS SDK sets a placeholder `UNUserNotificationCenter` delegate when the app binary
 loads. Up to Expo SDK 57, expo-notifications does not register its own delegate when one is already
 set, so its listeners never receive local notifications or taps on them.

 This subscriber sets the expo-notifications delegate during launch. OneSignal hooks into whatever
 delegate is set, handles its own notifications there, and passes every other notification on, so
 both SDKs keep working.

 It does nothing when:
 - expo-notifications is not installed
 - expo-notifications already registered itself, which it does from Expo SDK 58
 - the app or another library set a different delegate
 */
public class OneSignalNotificationsDelegateSubscriber: ExpoAppDelegateSubscriber {
  /// The placeholder delegate class in the OneSignal iOS SDK.
  private static let oneSignalPlaceholderClassName = "OSUNUserNotificationCenterDelegate"

  /// Runtime names of the expo-notifications delegate class. Expo SDK 55 renamed the Swift module
  /// from EXNotifications to ExpoNotifications. Looking the class up by name keeps this file free
  /// of a compile-time dependency on either one.
  private static let expoNotificationCenterManagerClassNames = [
    "ExpoNotifications.NotificationCenterManager",
    "EXNotifications.NotificationCenterManager",
  ]

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    Self.makeExpoNotificationsTheDelegateIfNeeded()
    return true
  }

  private static func makeExpoNotificationsTheDelegateIfNeeded() {
    let center = UNUserNotificationCenter.current()

    // Only replace OneSignal's placeholder. Any other delegate was set on purpose.
    guard let currentDelegate = center.delegate,
          NSStringFromClass(type(of: currentDelegate as AnyObject)) == oneSignalPlaceholderClassName else {
      return
    }
    guard let manager = expoNotificationCenterManager() else {
      return
    }

    center.delegate = manager
    NSLog(
      "[OneSignal] Set expo-notifications as the UNUserNotificationCenter delegate. " +
      "OneSignal handles its own notifications and passes the rest on to expo-notifications."
    )
  }

  /// Returns `NotificationCenterManager.shared` from expo-notifications, or nil when it is not installed.
  private static func expoNotificationCenterManager() -> UNUserNotificationCenterDelegate? {
    let sharedSelector = NSSelectorFromString("shared")
    for className in expoNotificationCenterManagerClassNames {
      guard let managerClass = NSClassFromString(className) else {
        continue
      }
      let classObject = managerClass as AnyObject
      guard classObject.responds(to: sharedSelector),
            let shared = classObject.perform(sharedSelector)?.takeUnretainedValue() else {
        continue
      }
      return shared as? UNUserNotificationCenterDelegate
    }
    return nil
  }
}
