require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'AurralDiscord'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.4'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Discord's Social SDK, installed by scripts/setup-discord-sdk.mjs and
  # git-ignored, since its terms bar redistributing it. Without it the module
  # compiles and reports Discord unavailable.
  if File.exist?(File.join(__dir__, 'discord_partner_sdk.xcframework'))
    s.vendored_frameworks = 'discord_partner_sdk.xcframework'
  end

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20'
  }

  # Top level only, so the framework's own headers stay out of the pod.
  s.source_files = "*.{h,mm,swift}"
  s.public_header_files = "DiscordBridge.h"
end
