"""
Module 2: Training Pipeline for Structural CNN Classifier
BeforeYouBuild AI - Coursework BAI505

This script trains the StructuralCNNClassifier on the 5 structural classes:
1. Beam / Column
2. Truss / Diagonal Brace
3. Bolted Flange Joint
4. Pier Bearing Pad
5. Stress Crack Defect

It performs:
- Mini-batch gradient descent using Adam optimizer
- CrossEntropyLoss optimization
- Evaluation with Train & Validation accuracy per epoch
- Checkpoint saving to weights/structural_cnn.pth
"""

import os
import sys
import time

try:
    import torch
    import torch.nn as nn
    import torch.optim as optim
    from .model import StructuralCNNClassifier
    from .dataset import get_dataloaders, CLASSES
except ImportError:
    torch = None


def train_model(num_epochs=15, batch_size=16, learning_rate=0.001, save_dir="weights"):
    if torch is None:
        print("[ERROR] PyTorch is not installed in the current environment.")
        print("To train this model, install dependencies: pip install torch torchvision Pillow numpy")
        return None

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"[Training] Using compute device: {device}")

    # 1. Load Data
    print("[Training] Loading augmented training & validation datasets...")
    train_loader, val_loader = get_dataloaders(batch_size=batch_size, samples_per_class=100)

    # 2. Instantiate Model
    model = StructuralCNNClassifier(num_classes=len(CLASSES), dropout_rate=0.3).to(device)

    # 3. Loss & Optimizer
    criterion = nn.CrossEntropyLoss()
    optimizer = optim.Adam(model.parameters(), lr=learning_rate, weight_decay=1e-4)
    scheduler = optim.lr_scheduler.StepLR(optimizer, step_size=5, gamma=0.5)

    history = {
        "train_loss": [],
        "train_acc": [],
        "val_loss": [],
        "val_acc": []
    }

    start_time = time.time()
    best_val_acc = 0.0

    print(f"\n--- Starting Training for {num_epochs} Epochs ---")
    for epoch in range(1, num_epochs + 1):
        # Training Phase
        model.train()
        running_loss = 0.0
        correct = 0
        total = 0

        for images, labels in train_loader:
            images, labels = images.to(device), labels.to(device)

            optimizer.zero_grad()
            outputs = model(images)
            loss = criterion(outputs, labels)
            loss.backward()
            optimizer.step()

            running_loss += loss.item() * images.size(0)
            _, preds = torch.max(outputs, 1)
            correct += (preds == labels).sum().item()
            total += labels.size(0)

        epoch_train_loss = running_loss / total
        epoch_train_acc = (correct / total) * 100.0

        # Validation Phase
        model.eval()
        val_loss = 0.0
        val_correct = 0
        val_total = 0

        with torch.no_grad():
            for images, labels in val_loader:
                images, labels = images.to(device), labels.to(device)
                outputs = model(images)
                loss = criterion(outputs, labels)

                val_loss += loss.item() * images.size(0)
                _, preds = torch.max(outputs, 1)
                val_correct += (preds == labels).sum().item()
                val_total += labels.size(0)

        epoch_val_loss = val_loss / val_total
        epoch_val_acc = (val_correct / val_total) * 100.0
        scheduler.step()

        history["train_loss"].append(round(epoch_train_loss, 4))
        history["train_acc"].append(round(epoch_train_acc, 2))
        history["val_loss"].append(round(epoch_val_loss, 4))
        history["val_acc"].append(round(epoch_val_acc, 2))

        print(f"Epoch [{epoch:02d}/{num_epochs:02d}] "
              f"Train Loss: {epoch_train_loss:.4f} | Acc: {epoch_train_acc:5.2f}% || "
              f"Val Loss: {epoch_val_loss:.4f} | Acc: {epoch_val_acc:5.2f}%")

        # Save Best Model Checkpoint
        if epoch_val_acc > best_val_acc:
            best_val_acc = epoch_val_acc
            os.makedirs(save_dir, exist_ok=True)
            save_path = os.path.join(save_dir, "structural_cnn.pth")
            torch.save(model.state_dict(), save_path)
            print(f"  -> Checkpoint saved to {save_path} (Val Acc: {best_val_acc:.2f}%)")

    elapsed = time.time() - start_time
    print(f"\n[Training Complete] Finished in {elapsed:.1f}s. Best Validation Accuracy: {best_val_acc:.2f}%\n")
    return history


if __name__ == "__main__":
    epochs = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    train_model(num_epochs=epochs)
