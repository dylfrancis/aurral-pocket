#include <jni.h>

#include <memory>
#include <optional>
#include <string>

#define DISCORDPP_IMPLEMENTATION
#include "discordpp.h"

// Discord's documented route on Android: with an application id and no
// sign-in, the SDK hands the status to the Discord app on the phone.

namespace {

JavaVM *javaVm = nullptr;
jclass bridgeClass = nullptr;
jmethodID onShown = nullptr;
std::unique_ptr<discordpp::Client> client;
uint64_t clientAppId = 0;

/**
 * Text arrives as UTF-8 bytes: JNI's own string conversion is modified UTF-8,
 * which splits an emoji into two invalid halves.
 */
std::optional<std::string> text(JNIEnv *env, jbyteArray value) {
  if (!value) return std::nullopt;
  jsize length = env->GetArrayLength(value);
  std::string copy(static_cast<size_t>(length), '\0');
  env->GetByteArrayRegion(value, 0, length, reinterpret_cast<jbyte *>(copy.data()));
  return copy;
}

void report(jlong request, const discordpp::ClientResult &result) {
  JNIEnv *env = nullptr;
  if (javaVm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6) != JNI_OK) return;
  jstring error = result.Successful() ? nullptr : env->NewStringUTF(result.ToString().c_str());
  env->CallStaticVoidMethod(bridgeClass, onShown, request, error);
  // Left pending, it would abort the next JNI call the SDK's loop makes.
  if (env->ExceptionCheck()) {
    env->ExceptionDescribe();
    env->ExceptionClear();
  }
  if (error) env->DeleteLocalRef(error);
}

discordpp::Client &clientFor(uint64_t appId) {
  if (!client || clientAppId != appId) {
    client = std::make_unique<discordpp::Client>();
    // The player owns the audio.
    client->SetEngineManagedAudioSession(true);
    client->SetApplicationId(appId);
    clientAppId = appId;
  }
  return *client;
}

}  // namespace

extern "C" JNIEXPORT jint JNI_OnLoad(JavaVM *vm, void *) {
  javaVm = vm;
  JNIEnv *env = nullptr;
  if (vm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6) != JNI_OK) return JNI_ERR;
  jclass found = env->FindClass("expo/modules/discord/DiscordBridge");
  if (!found) return JNI_ERR;
  bridgeClass = static_cast<jclass>(env->NewGlobalRef(found));
  onShown = env->GetStaticMethodID(bridgeClass, "onShown", "(JLjava/lang/String;)V");
  return onShown ? JNI_VERSION_1_6 : JNI_ERR;
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_discord_DiscordBridge_nativeShow(
    JNIEnv *env, jclass, jlong appId, jbyteArray title, jbyteArray artist, jbyteArray album,
    jbyteArray coverUrl, jbyteArray buttonUrl, jlong startMs, jlong endMs, jlong request) {
  discordpp::Activity activity{};
  activity.SetType(discordpp::ActivityTypes::Listening);
  activity.SetStatusDisplayType(discordpp::StatusDisplayTypes::Details);
  activity.SetDetails(text(env, title));
  activity.SetState(text(env, artist));
  if (auto cover = text(env, coverUrl)) {
    discordpp::ActivityAssets assets{};
    assets.SetLargeImage(cover);
    assets.SetLargeText(text(env, album));
    activity.SetAssets(assets);
  }
  if (auto url = text(env, buttonUrl)) {
    discordpp::ActivityButton button{};
    button.SetLabel("View on Aurral");
    button.SetUrl(*url);
    activity.AddButton(button);
  }
  discordpp::ActivityTimestamps timestamps{};
  timestamps.SetStart(static_cast<uint64_t>(startMs));
  if (endMs > startMs) timestamps.SetEnd(static_cast<uint64_t>(endMs));
  activity.SetTimestamps(timestamps);

  clientFor(static_cast<uint64_t>(appId))
      .UpdateRichPresence(std::move(activity),
                          [request](const discordpp::ClientResult &result) { report(request, result); });
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_discord_DiscordBridge_nativeClear(JNIEnv *, jclass) {
  if (client) client->ClearRichPresence();
}

/** Lets go of the Discord app until the next song. */
extern "C" JNIEXPORT void JNICALL Java_expo_modules_discord_DiscordBridge_nativeStop(JNIEnv *, jclass) {
  client.reset();
  clientAppId = 0;
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_discord_DiscordBridge_nativeRunCallbacks(JNIEnv *, jclass) {
  discordpp::RunCallbacks();
}
