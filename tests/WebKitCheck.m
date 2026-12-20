// Compile with the macOS command-line tools. This never accesses a Safari profile.
#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
static WKWebExtensionController *controller;
static WKWebExtensionContext *context;
static WKWebView *view;
static void fail(NSString *message, id reason) {
  NSLog(@"FAIL %@ %@",message,reason);
  exit(1);
}
// One window and one tab, backed by a local response in an isolated data store.
// The extension still has to query the active tab and inject its actual bundle.
@interface FixtureTab : NSObject <WKWebExtensionTab, WKWebExtensionWindow, WKNavigationDelegate>
@property (strong) WKWebView *page;
@property (copy) void (^onLoad)(void);
@end
@implementation FixtureTab
- (NSArray *)tabsForWebExtensionContext:(WKWebExtensionContext *)ctx { return @[ self ]; }
- (id<WKWebExtensionTab>)activeTabForWebExtensionContext:(WKWebExtensionContext *)ctx { return self; }
- (id<WKWebExtensionWindow>)windowForWebExtensionContext:(WKWebExtensionContext *)ctx { return self; }
- (WKWebView *)webViewForWebExtensionContext:(WKWebExtensionContext *)ctx { return self.page; }
- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
  [context userGesturePerformedInTab:self];
  self.onLoad();
}
@end
static FixtureTab *tab;
static void verifyPage(NSString *page, NSString *script, void (^next)(void)) {
  NSURL *url = [NSURL URLWithString:page relativeToURL:context.baseURL];
  [view loadRequest:[NSURLRequest requestWithURL:url]];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1800*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
    [view evaluateJavaScript:script completionHandler:^(id result, NSError *error) {
      if (error || ![result isEqual:@YES] || context.errors.count) fail(page,error ?: result ?: context.errors);
      NSLog(@"PASS WebKit extension resource %@",page);
      next();
    }];
  });
}
static void verifyCapture(NSString *path, NSString *fixture, void (^next)(void)) {
  tab.onLoad = ^{
    verifyPage(@"popup.html", @"(document.querySelector('.capture .meta')?.innerText.includes('2 条消息') && !document.querySelector('.capture .attention')) || document.body.innerText", ^{
      NSLog(@"PASS activeTab + scripting on %@", path);
      next();
    });
  };
  NSURL *url = [NSURL URLWithString:[@"https://chatgpt.com/c/" stringByAppendingString:path]];
  [tab.page loadSimulatedRequest:[NSURLRequest requestWithURL:url] responseHTMLString:fixture];
}
// Reuse the same extension document, as a popover does. Check the button and
// height throughout the refresh, not just the final count after it settles.
static void verifyRefresh(void) {
  NSString *append = @"document.querySelector('[role=region]').insertAdjacentHTML('beforeend',"
    "'<div data-user-message-bubble>C</div><div data-response-body>D</div>')";
  [tab.page evaluateJavaScript:append completionHandler:^(id value, NSError *error) {
    if (error) fail(@"Fixture update", error);
    NSString *run = @"window.refreshButton=document.querySelector('[aria-label=重新读取]');"
      "window.heights=[document.querySelector('.popup-shell').offsetHeight];"
      "window.observer=new MutationObserver(()=>heights.push(document.querySelector('.popup-shell').offsetHeight));"
      "observer.observe(document.body,{childList:true,subtree:true,attributes:true});"
      "refreshButton.click()";
    [view evaluateJavaScript:run completionHandler:^(id result, NSError *error) {
      if (error) fail(@"Refresh click", error);
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 1000*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        NSString *check = @"observer.disconnect();"
          "const updated=document.querySelector('.capture .meta')?.innerText.includes('4 条消息');"
          "(refreshButton.isConnected && updated && new Set(heights).size===1) || JSON.stringify({heights,updated,connected:refreshButton.isConnected})";
        [view evaluateJavaScript:check completionHandler:^(id result, NSError *error) {
          if (error || ![result isEqual:@YES] || context.errors.count) fail(@"Refresh stability",error ?: result ?: context.errors);
          NSLog(@"PASS native WebKit refresh 2 → 4, unchanged height and button");
          exit(0);
        }];
      });
    }];
  }];
}
static void verifyTab(void) {
  WKWebViewConfiguration *config = [WKWebViewConfiguration new];
  config.webExtensionController = controller;
  config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
  tab = [FixtureTab new];
  tab.page = [[WKWebView alloc] initWithFrame:NSMakeRect(0,0,980,720) configuration:config];
  tab.page.navigationDelegate = tab;
  [controller didOpenWindow:tab];
  [controller didFocusWindow:tab];
  verifyCapture(@"legacy", @"<main><div data-message-author-role='user'>A</div><div data-message-author-role='assistant'>B</div></main>", ^{
    verifyCapture(@"timeline", @"<main><div data-app-action-timeline-scroll role='region'><div data-turn-key='first'>"
      "<div data-content-search-unit-key='t:0:user'><div data-user-message-bubble='true'>A</div></div>"
      "<div data-content-search-unit-key='t:2:assistant'><div data-response-body><p>B</p></div></div>"
      "</div></div></main>", ^{
        verifyRefresh();
      });
  });
}
int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if(argc!=2)return 2;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    NSString *path=[NSString stringWithUTF8String:argv[1]];
    if (!path.isAbsolutePath) path=[NSFileManager.defaultManager.currentDirectoryPath stringByAppendingPathComponent:path];
    NSURL *url=[NSURL fileURLWithPath:path.stringByStandardizingPath];
    [WKWebExtension extensionWithResourceBaseURL:url completionHandler:^(WKWebExtension *ext, NSError *error) {
      if(error || !ext)fail(@"Cannot open extension",error);
      NSLog(@"%@ v%@ · MV%.0f · permissions %@ · optional domains %@",ext.displayName,ext.version,ext.manifestVersion,ext.requestedPermissions,ext.optionalPermissionMatchPatterns);
      NSImage *icon=[ext actionIconForSize:NSMakeSize(32,32)];
      if (ext.requestedPermissionMatchPatterns.count || ext.optionalPermissionMatchPatterns.count)
        fail(@"Unexpected host permission", ext.optionalPermissionMatchPatterns);
      if (!icon || ext.manifestVersion!=3 || ext.errors.count || ext.hasInjectedContent || ext.hasBackgroundContent)fail(@"Manifest/icon errors",ext.errors);
      controller=[[WKWebExtensionController alloc] initWithConfiguration:WKWebExtensionControllerConfiguration.nonPersistentConfiguration];
      context=[WKWebExtensionContext contextForExtension:ext];
      for (WKWebExtensionPermission permission in ext.requestedPermissions)
        [context setPermissionStatus:WKWebExtensionContextPermissionStatusGrantedExplicitly forPermission:permission];
      NSError *loadError=nil;
      if (![controller loadExtensionContext:context error:&loadError])fail(@"Unable to load context",loadError);
      view=[[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1280,820) configuration:context.webViewConfiguration];
      verifyPage(@"workspace.html?demo=1",@"document.querySelectorAll('.point').length===10 && document.querySelector('.paper').textContent.includes('35,000') && !!globalThis.browser?.runtime?.id",^{
        verifyPage(@"popup.html",@"document.querySelector('.brand')?.innerText==='ContinuePlease' && !!document.querySelector('.empty')",^{
          verifyTab();
        });
      });
    }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20*NSEC_PER_SEC), dispatch_get_main_queue(), ^{fail(@"Timeout",nil);});
    [NSApp run];
  }
  return 1;
}
