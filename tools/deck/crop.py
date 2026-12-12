"""Cuts the parts of the screenshots that the slides use into shots/crops/."""
import os
from PIL import Image

os.makedirs('shots/crops', exist_ok=True)
CROPS = {'away': ('patient-away', (264, 100, 1440, 780)), 'staffq': ('staff-queue', (264, 100, 1440, 1010)), 'chart': ('staff-chart', (264, 100, 1440, 900)),
         'emerg': ('patient-emergency', (296, 380, 842, 1500)), 'staffem': ('staff-queue', (296, 336, 656, 990))}
for name, (source, box) in CROPS.items():
    Image.open(f'shots/{source}.png').convert('RGB').crop(box).save(f'shots/crops/{name}.png', optimize=True)
    print('cropped', name)
