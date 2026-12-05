"""
Module 2: Deep Learning Foundations - PyTorch 4-Layer CNN Model
BeforeYouBuild AI - SDNET2018 6-Class Structural Component & Fault Classifier

Syllabus Topics Covered:
1. Basics of CNNs: Conv2d, BatchNorm2d, ReLU activation, MaxPool2d.
2. Regularization & Dropout: 30% dropout rate prevents overfitting.
3. Fully connected classifier head outputting 6-class logits.
"""

import os

try:
    import torch
    import torch.nn as nn
except ImportError:
    torch = None
    nn = object


class StructuralCNNClassifier(nn.Module if torch else object):
    def __init__(self, num_classes=6, in_channels=3, dropout_rate=0.3):
        super().__init__()
        self.features = nn.Sequential(
            # Block 1: 128x128 -> 64x64
            nn.Conv2d(in_channels, 32, kernel_size=3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            # Block 2: 64x64 -> 32x32
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            # Block 3: 32x32 -> 16x16
            nn.Conv2d(64, 128, kernel_size=3, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
            # Block 4: 16x16 -> 8x8
            nn.Conv2d(128, 256, kernel_size=3, padding=1),
            nn.BatchNorm2d(256),
            nn.ReLU(True),
            nn.MaxPool2d(2, 2),
        )
        self.classifier = nn.Sequential(
            nn.Dropout(dropout_rate),
            nn.Linear(256 * 8 * 8, 256),
            nn.ReLU(True),
            nn.Dropout(dropout_rate),
            nn.Linear(256, num_classes),
        )

    def forward(self, x):
        x = self.features(x)
        x = x.view(x.size(0), -1)
        return self.classifier(x)


def get_model(num_classes=6, pretrained_weights=None):
    if torch is None:
        raise ImportError("PyTorch required: pip install torch torchvision")
    model = StructuralCNNClassifier(num_classes=num_classes)
    if pretrained_weights and os.path.exists(pretrained_weights):
        model.load_state_dict(torch.load(pretrained_weights, map_location="cpu"))
    return model


if __name__ == "__main__":
    if torch is not None:
        net = StructuralCNNClassifier(num_classes=6)
        dummy_input = torch.randn(2, 3, 128, 128)
        out = net(dummy_input)
        print("Model instantiated successfully. Output shape:", out.shape)
    else:
        print("PyTorch is not installed in the environment.")
