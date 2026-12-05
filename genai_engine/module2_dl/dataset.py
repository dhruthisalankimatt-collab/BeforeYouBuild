"""
Module 2: Deep Learning Foundations - Dataset & Augmentation Pipeline
BeforeYouBuild AI - SDNET2018 6-Class Structural Component & Fault Classifier

6 Target Classes (SDNET2018):
   - 0: 0_Deck_Normal
   - 1: 1_Deck_Cracked
   - 2: 2_Wall_Normal
   - 3: 3_Wall_Cracked
   - 4: 4_Pavement_Normal
   - 5: 5_Pavement_Cracked
"""

import os

try:
    import torch
    from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler
    import torchvision.transforms as transforms
    from torchvision.datasets import ImageFolder
    from PIL import Image, ImageDraw
except ImportError:
    torch = None

CLASSES = [
    "0_Deck_Normal",
    "1_Deck_Cracked",
    "2_Wall_Normal",
    "3_Wall_Cracked",
    "4_Pavement_Normal",
    "5_Pavement_Cracked",
]

DATA_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "processed"))


def get_data_transforms():
    """
    Module 2 Data Augmentation Pipeline:
    - Rotation invariance (-20 to +20 deg)
    - Horizontal & vertical flip invariance
    - Brightness/contrast jitter for lighting invariance
    - Normalization (mean=[0.5, 0.5, 0.5], std=[0.5, 0.5, 0.5])
    """
    if torch is None:
        return None

    train_transform = transforms.Compose([
        transforms.Resize((128, 128)),
        transforms.RandomRotation(degrees=(-20, 20)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.2),
        transforms.ColorJitter(brightness=0.25, contrast=0.25),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.5, 0.5, 0.5], std=[0.5, 0.5, 0.5])
    ])

    val_transform = transforms.Compose([
        transforms.Resize((128, 128)),
        transforms.ToTensor(),
        transforms.Normalize(mean=[0.5, 0.5, 0.5], std=[0.5, 0.5, 0.5])
    ])

    return {"train": train_transform, "val": val_transform}


class SyntheticStructuralDataset(Dataset):
    """
    Offline fallback generator across the 6 structural surface/fault classes
    when processed SDNET2018 images have not yet been generated.
    """
    def __init__(self, num_samples_per_class=60, transform=None):
        self.transform = transform
        self.samples = []
        for class_idx in range(len(CLASSES)):
            for i in range(num_samples_per_class):
                self.samples.append((class_idx, i))

    def __len__(self):
        return len(self.samples)

    def _generate_patch(self, class_idx: int) -> Image.Image:
        base_colors = [
            (155, 160, 165),  # Deck
            (150, 155, 160),  # Deck cracked
            (180, 175, 170),  # Wall
            (175, 170, 165),  # Wall cracked
            (120, 122, 125),  # Pavement
            (115, 118, 120),  # Pavement cracked
        ]
        img = Image.new("RGB", (128, 128), color=base_colors[class_idx])
        draw = ImageDraw.Draw(img)

        # Odd indices (1, 3, 5) represent cracked fault surfaces
        if class_idx % 2 == 1:
            crack_points = [(24, 58), (48, 46), (68, 72), (88, 42), (110, 62)]
            draw.line(crack_points, fill=(35, 35, 35), width=3)
            draw.line([(68, 72), (78, 96)], fill=(45, 45, 45), width=2)

        return img

    def __getitem__(self, idx):
        class_idx, _ = self.samples[idx]
        patch_img = self._generate_patch(class_idx)
        if self.transform:
            patch_tensor = self.transform(patch_img)
        else:
            patch_tensor = transforms.ToTensor()(patch_img)
        return patch_tensor, class_idx


def get_dataloaders(batch_size=32, samples_per_class=60, root_dir=None):
    """
    Loads real processed SDNET2018 6-class ImageFolder datasets from
    genai_engine/data/processed/{train,val}, with synthetic fallback.
    """
    if torch is None:
        return None, None

    transforms_dict = get_data_transforms()
    target_dir = root_dir or DATA_DIR
    train_dir = os.path.join(target_dir, "train")
    val_dir = os.path.join(target_dir, "val")

    use_image_folder = False
    if os.path.exists(train_dir) and os.path.exists(val_dir):
        total_train_imgs = sum(len(files) for _, _, files in os.walk(train_dir))
        if total_train_imgs >= 12:
            use_image_folder = True

    if use_image_folder:
        try:
            train_set = ImageFolder(train_dir, transform=transforms_dict["train"])
            val_set = ImageFolder(val_dir, transform=transforms_dict["val"])
            print(f"[Dataset] Loaded SDNET2018 6-class data from {target_dir}: {len(train_set)} train, {len(val_set)} val")

            class_counts = [0] * len(CLASSES)
            for _, label in train_set.samples:
                if label < len(class_counts):
                    class_counts[label] += 1

            sample_weights = [1.0 / max(1, class_counts[label]) for _, label in train_set.samples]
            sampler = WeightedRandomSampler(sample_weights, num_samples=len(sample_weights), replacement=True)

            train_loader = DataLoader(train_set, batch_size=batch_size, sampler=sampler)
            val_loader = DataLoader(val_set, batch_size=batch_size, shuffle=False)
            return train_loader, val_loader
        except Exception as e:
            print(f"[Dataset] Failed loading ImageFolder ({e}), falling back to synthetic generator.")

    train_set = SyntheticStructuralDataset(num_samples_per_class=samples_per_class, transform=transforms_dict["train"])
    val_set = SyntheticStructuralDataset(num_samples_per_class=20, transform=transforms_dict["val"])
    return DataLoader(train_set, batch_size=batch_size, shuffle=True), DataLoader(val_set, batch_size=batch_size, shuffle=False)
