// Installed copies fetch this URL on update. Retire the old registration.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(retire()));

async function retire(){
  const registration=self.registration;
  try{
    const subscription=await registration.pushManager?.getSubscription();
    await subscription?.unsubscribe();
  }finally{
    await registration.unregister();
  }
}
