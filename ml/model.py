"""A small TrackNet-style U-Net: three stacked RGB frames in, a ball-centre heatmap out."""
import torch
from torch import nn


def block(inp: int, out: int) -> nn.Sequential:
    layers = []
    for i in (inp, out):
        layers += [nn.Conv2d(i, out, 3, padding=1, bias=False), nn.BatchNorm2d(out), nn.ReLU(inplace=True)]
    return nn.Sequential(*layers)


class BallNet(nn.Module):
    def __init__(self, width: int = 16):
        super().__init__()
        w = width
        self.enc1 = block(9, w)
        self.enc2 = block(w, w * 2)
        self.enc3 = block(w * 2, w * 4)
        self.enc4 = block(w * 4, w * 8)
        self.pool = nn.MaxPool2d(2)
        self.dec3 = block(w * 12, w * 4)
        self.dec2 = block(w * 6, w * 2)
        self.dec1 = block(w * 3, w)
        self.head = nn.Conv2d(w, 1, 1)
        nn.init.constant_(self.head.bias, -4.6)  # start near "no ball anywhere"

    @staticmethod
    def up(x: torch.Tensor, like: torch.Tensor) -> torch.Tensor:
        x = nn.functional.interpolate(x, size=like.shape[-2:], mode="nearest")
        return torch.cat([x, like], dim=1)

    def logits(self, x: torch.Tensor) -> torch.Tensor:
        a = self.enc1(x)
        b = self.enc2(self.pool(a))
        c = self.enc3(self.pool(b))
        d = self.enc4(self.pool(c))
        c = self.dec3(self.up(d, c))
        b = self.dec2(self.up(c, b))
        a = self.dec1(self.up(b, a))
        return self.head(a)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.sigmoid(self.logits(x))


def focal_loss(logits: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
    """Penalty-reduced focal loss for a heatmap with very few positive pixels."""
    p = torch.sigmoid(logits).clamp(1e-4, 1 - 1e-4)
    positive = (target > 0.95).float()
    pos = -torch.log(p) * (1 - p) ** 2 * positive
    neg = -torch.log(1 - p) * p**2 * (1 - target) ** 4 * (1 - positive)
    return (pos.sum() + neg.sum()) / positive.sum().clamp(min=1)
