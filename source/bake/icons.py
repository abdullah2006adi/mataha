# يفرغ البياض خارج الإطار الذهبي ويولد مقاسات الأيقونة: python3 icons.py الصورة مجلد_الإخراج
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
src, out = sys.argv[1:3]
im = np.asarray(Image.open(src).convert('RGB')).astype(float); H, W = im.shape[:2]
near = im.min(2) > 215                                   # أبيض وظلال رمادية فاتحة
near &= (im.max(2) - im.min(2)) < 28
lab, _ = nd.label(near); ids = {lab[y, x] for y in (0, H-1) for x in (0, W-1)} - {0}
bg = np.isin(lab, list(ids))
fg = nd.binary_fill_holes(nd.binary_opening(~bg, iterations=2))
lab, n = nd.label(fg); fg = lab == 1 + np.argmax(nd.sum(fg, lab, range(1, n+1)))
# لمعة الذهب شبه بيضاء فقد تُحذف خطأ: نكمل كل زاوية من مرآتها ثم نأخذ الغلاف المحدب
from skimage.morphology import convex_hull_image
ys, xs = np.where(fg); y0, y1, x0, x1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
print('box', x0, x1, y0, y1, 'of', W, H)
b = fg[y0:y1, x0:x1]; fg[y0:y1, x0:x1] = convex_hull_image(b | b[:, ::-1])
core = nd.binary_erosion(fg, iterations=3, border_value=1)   # نأخذ لون الحافة من داخل الإطار فلا تبقى هالة بيضاء
idx = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
solid = im[idx[0], idx[1]]
a = np.clip(nd.gaussian_filter(nd.binary_erosion(fg, iterations=1, border_value=1).astype(float), 1, mode='nearest'), 0, 1)
clear = Image.fromarray(np.dstack([solid, a*255]).round().astype(np.uint8), 'RGBA')
S = max(H, W); sq = Image.new('RGBA', (S, S)); sq.paste(clear, ((S-W)//2, (S-H)//2)); L = Image.LANCZOS
for s in (512, 192): sq.resize((s, s), L).save(f'{out}/icon-{s}.png', optimize=True)
sq.save(f'{out}/favicon.ico', sizes=[(16,16),(32,32),(48,48),(256,256)])
def on(bg, k, s):                                        # نسخة بخلفية ممتلئة للجوال
    c = Image.new('RGBA', (s, s), bg); n = round(s*k); i = sq.resize((n, n), L); c.alpha_composite(i, ((s-n)//2,)*2); return c.convert('RGB')
on('#c98a1c', 1, 180).save(f'{out}/apple-touch-icon.png', optimize=True)
on('#123f86', .80, 512).save(f'{out}/icon-maskable-512.png', optimize=True)
print('corner alpha', [int(np.asarray(sq)[y, x, 3]) for y in (0, S-1) for x in (0, S-1)], 'center', np.asarray(sq)[S//2, S//2, 3], 'clear %', round(100*(a < .5).mean(), 2))
