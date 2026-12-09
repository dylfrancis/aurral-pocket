#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^DiscordTokensHandler)(NSDictionary<NSString *, id> *_Nullable tokens,
                                     NSString *_Nullable error);
typedef void (^DiscordDoneHandler)(NSString *_Nullable error);

/// The Social SDK's C++ client, for Swift. Call it on the main thread, where
/// its handlers also run.
@interface DiscordBridge : NSObject

/// False in a build without discord_partner_sdk.xcframework.
@property(class, nonatomic, readonly) BOOL isAvailable;

@property(nonatomic, copy, nullable) void (^onStatus)(NSString *status, NSString *_Nullable error);

- (void)authorize:(uint64_t)appId completion:(DiscordTokensHandler)completion;
- (void)refresh:(uint64_t)appId
          token:(NSString *)refreshToken
     completion:(DiscordTokensHandler)completion;
- (void)revoke:(uint64_t)appId token:(NSString *)token completion:(DiscordDoneHandler)completion;
- (void)connect:(NSString *)accessToken completion:(DiscordDoneHandler)completion;
- (void)disconnect;
- (void)showTitle:(NSString *)title
           artist:(nullable NSString *)artist
            album:(nullable NSString *)album
         coverUrl:(nullable NSString *)coverUrl
        buttonUrl:(nullable NSString *)buttonUrl
          startMs:(uint64_t)startMs
            endMs:(uint64_t)endMs
       completion:(DiscordDoneHandler)completion;
- (void)clear;

@end

NS_ASSUME_NONNULL_END
