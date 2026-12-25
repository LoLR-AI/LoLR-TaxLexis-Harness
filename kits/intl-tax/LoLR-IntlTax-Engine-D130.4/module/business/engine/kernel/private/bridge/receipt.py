"""Internal, immutable-replay prototype. The trusted host supplies current head and access.
Bundles and receipt stores must not be exposed externally. No production authentication here.
"""
from core.catalog import fingerprint

def current(item,anchor,*,can_read=False):
    if can_read is not True or item['issued']is not False: raise PermissionError('access')
    observed=fingerprint({k:v for k,v in item.items()if k!='digest'})
    if anchor!=observed or anchor!=item['digest']:raise ValueError('stale_or_changed')
    return item['display']
