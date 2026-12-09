#import "DiscordBridge.h"

#if __has_include(<discord_partner_sdk/discordpp.h>)
#define HAS_DISCORD_SDK 1
#define DISCORDPP_IMPLEMENTATION
#include <discord_partner_sdk/discordpp.h>
#include <memory>
#endif

#if HAS_DISCORD_SDK

static NSString *asString(const std::string &value) {
  return [[NSString alloc] initWithBytes:value.data()
                                  length:value.size()
                                encoding:NSUTF8StringEncoding] ?: @"";
}

static NSString *_Nullable errorOf(const discordpp::ClientResult &result) {
  return result.Successful() ? nil : asString(result.ToString());
}

@implementation DiscordBridge {
  std::shared_ptr<discordpp::Client> _client;
  dispatch_source_t _pump;
  NSInteger _waiting;
  BOOL _online;
}

+ (BOOL)isAvailable {
  return YES;
}

- (void)dealloc {
  if (_pump) dispatch_source_cancel(_pump);
}

/// Made on first use, so the SDK does nothing for anyone who never connects.
- (std::shared_ptr<discordpp::Client>)client {
  if (_client) return _client;
  _client = std::make_shared<discordpp::Client>();
  // The player owns the audio session.
  _client->SetEngineManagedAudioSession(true);

  __weak DiscordBridge *weakSelf = self;
  _client->SetStatusChangedCallback([weakSelf](discordpp::Client::Status status,
                                               discordpp::Client::Error error, int32_t detail) {
    [weakSelf statusChanged:status error:error detail:detail];
  });
  return _client;
}

- (void)statusChanged:(discordpp::Client::Status)status
                error:(discordpp::Client::Error)error
               detail:(int32_t)detail {
  if (status == discordpp::Client::Status::Disconnected) {
    _online = NO;
    [self updatePump];
  }
  if (!self.onStatus) return;
  NSString *problem = error == discordpp::Client::Error::None
      ? nil
      : [NSString stringWithFormat:@"%s (%d)", discordpp::EnumToString(error), detail];
  self.onStatus(@(discordpp::EnumToString(status)), problem);
}

/// The SDK hands over its results only when asked, so ask while it's connected
/// or an answer is due.
- (void)updatePump {
  BOOL needed = _online || _waiting > 0;
  if (needed && !_pump) {
    _pump = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
    dispatch_source_set_timer(_pump, DISPATCH_TIME_NOW, 200 * NSEC_PER_MSEC, 50 * NSEC_PER_MSEC);
    dispatch_source_set_event_handler(_pump, ^{
      discordpp::RunCallbacks();
    });
    dispatch_resume(_pump);
  } else if (!needed && _pump) {
    dispatch_source_cancel(_pump);
    _pump = nil;
  }
}

- (void)startWaiting {
  _waiting += 1;
  [self updatePump];
}

- (void)stopWaiting {
  _waiting -= 1;
  [self updatePump];
}

- (discordpp::Client::TokenExchangeCallback)tokensCallback:(DiscordTokensHandler)completion {
  return [self, completion](discordpp::ClientResult result, std::string accessToken,
                            std::string refreshToken, discordpp::AuthorizationTokenType,
                            int32_t expiresIn, std::string) {
    [self stopWaiting];
    if (!result.Successful()) {
      completion(nil, errorOf(result));
      return;
    }
    completion(@{
      @"accessToken" : asString(accessToken),
      @"refreshToken" : asString(refreshToken),
      @"expiresIn" : @(expiresIn),
    }, nil);
  };
}

- (void)authorize:(uint64_t)appId completion:(DiscordTokensHandler)completion {
  auto client = [self client];
  auto verifier = client->CreateAuthorizationCodeVerifier();
  discordpp::AuthorizationArgs args{};
  args.SetClientId(appId);
  // Discord has nothing smaller an app can ask for, though this also covers
  // the friends list and invites.
  args.SetScopes(discordpp::Client::GetDefaultPresenceScopes());
  args.SetCodeChallenge(verifier.Challenge());
  [self startWaiting];
  client->Authorize(args, [self, appId, verifier, completion](discordpp::ClientResult result,
                                                              std::string code,
                                                              std::string redirectUri) {
    if (!result.Successful()) {
      [self stopWaiting];
      completion(nil, errorOf(result));
      return;
    }
    [self client]->GetToken(appId, code, verifier.Verifier(), redirectUri,
                            [self tokensCallback:completion]);
  });
}

- (void)refresh:(uint64_t)appId
          token:(NSString *)refreshToken
     completion:(DiscordTokensHandler)completion {
  [self startWaiting];
  [self client]->RefreshToken(appId, refreshToken.UTF8String, [self tokensCallback:completion]);
}

- (void)revoke:(uint64_t)appId token:(NSString *)token completion:(DiscordDoneHandler)completion {
  [self startWaiting];
  [self client]->RevokeToken(appId, token.UTF8String,
                             [self, completion](discordpp::ClientResult result) {
                               [self stopWaiting];
                               completion(errorOf(result));
                             });
}

- (void)connect:(NSString *)accessToken completion:(DiscordDoneHandler)completion {
  [self startWaiting];
  [self client]->UpdateToken(discordpp::AuthorizationTokenType::Bearer, accessToken.UTF8String,
                             [self, completion](discordpp::ClientResult result) {
                               if (result.Successful()) {
                                 _online = YES;
                                 [self client]->Connect();
                               }
                               [self stopWaiting];
                               completion(errorOf(result));
                             });
}

- (void)disconnect {
  if (_client) _client->Disconnect();
}

- (void)showTitle:(NSString *)title
           artist:(NSString *)artist
            album:(NSString *)album
         coverUrl:(NSString *)coverUrl
        buttonUrl:(NSString *)buttonUrl
          startMs:(uint64_t)startMs
            endMs:(uint64_t)endMs
       completion:(DiscordDoneHandler)completion {
  discordpp::Activity activity{};
  activity.SetType(discordpp::ActivityTypes::Listening);
  activity.SetStatusDisplayType(discordpp::StatusDisplayTypes::Details);
  activity.SetDetails(std::string(title.UTF8String));
  if (artist) activity.SetState(std::string(artist.UTF8String));
  if (coverUrl) {
    discordpp::ActivityAssets assets{};
    assets.SetLargeImage(std::string(coverUrl.UTF8String));
    if (album) assets.SetLargeText(std::string(album.UTF8String));
    activity.SetAssets(assets);
  }
  if (buttonUrl) {
    discordpp::ActivityButton button{};
    button.SetLabel("View on Aurral");
    button.SetUrl(std::string(buttonUrl.UTF8String));
    activity.AddButton(button);
  }
  discordpp::ActivityTimestamps timestamps{};
  timestamps.SetStart(startMs);
  if (endMs > startMs) timestamps.SetEnd(endMs);
  activity.SetTimestamps(timestamps);

  [self startWaiting];
  [self client]->UpdateRichPresence(std::move(activity),
                                    [self, completion](discordpp::ClientResult result) {
                                      [self stopWaiting];
                                      completion(errorOf(result));
                                    });
}

- (void)clear {
  if (_client) _client->ClearRichPresence();
}

@end

#else

static NSString *const kUnavailable = @"This build has no Discord SDK";

@implementation DiscordBridge

+ (BOOL)isAvailable {
  return NO;
}

- (void)authorize:(uint64_t)appId completion:(DiscordTokensHandler)completion {
  completion(nil, kUnavailable);
}

- (void)refresh:(uint64_t)appId
          token:(NSString *)refreshToken
     completion:(DiscordTokensHandler)completion {
  completion(nil, kUnavailable);
}

- (void)revoke:(uint64_t)appId token:(NSString *)token completion:(DiscordDoneHandler)completion {
  completion(kUnavailable);
}

- (void)connect:(NSString *)accessToken completion:(DiscordDoneHandler)completion {
  completion(kUnavailable);
}

- (void)disconnect {
}

- (void)showTitle:(NSString *)title
           artist:(NSString *)artist
            album:(NSString *)album
         coverUrl:(NSString *)coverUrl
        buttonUrl:(NSString *)buttonUrl
          startMs:(uint64_t)startMs
            endMs:(uint64_t)endMs
       completion:(DiscordDoneHandler)completion {
  completion(kUnavailable);
}

- (void)clear {
}

@end

#endif
