"""Optical flow and image-domain differential operators."""

import cv2
import numpy as np


def estimate_optical_flow(a, b):
    # Compute bidirectional correspondence once per source pair, never per role.
    window = max(5, (min(a.shape) // 4) | 1)
    return cv2.calcOpticalFlowFarneback(a, b, None, 0.5, 2, window, 3, 5, 1.2, 0)


def sample_field(a, p):
    q = np.asarray(p, np.float32).reshape(1, 1, 2)
    return cv2.remap(a, q, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0, 0]


def image_gradient(im):
    im = np.asarray(im, dtype=np.float32)
    return cv2.Sobel(im, cv2.CV_32F, 1, 0, ksize=3, scale=0.125), cv2.Sobel(
        im, cv2.CV_32F, 0, 1, ksize=3, scale=0.125
    )
