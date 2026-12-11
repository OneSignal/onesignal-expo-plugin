require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'OneSignalExpoPlugin'
  s.version        = package['version']
  s.summary        = 'Native iOS support for onesignal-expo-plugin'
  s.description    = 'Lets expo-notifications and the OneSignal SDK share the UNUserNotificationCenter delegate.'
  s.license        = package['license']
  s.author         = 'OneSignal'
  s.homepage       = package['homepage']
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: 'https://github.com/OneSignal/onesignal-expo-plugin.git' }
  s.static_framework = true

  # No dependency on expo-notifications. Its delegate class is looked up at runtime, so this pod
  # builds whether or not the app installs expo-notifications, and under either of its pod names.
  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.{h,m,swift}'
end
